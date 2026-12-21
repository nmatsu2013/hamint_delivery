import type {
  CustomerAddressEntity,
  CustomerAddressInput,
  CustomerEntity,
  CustomerInformationHistoryEntity,
  DoctorInformationHistoryEntity,
} from '../domain/entities/customer.entity.js';
import type { ProductEntity } from '../domain/entities/product.entity.js';
import type { IUnitOfWork, RepositoryContext } from '../domain/repositories/unit-of-work.interface.js';
import { addDays, isValidDateString, todayInTokyo } from '../config/date.js';
import { ensureFound } from './service-support.js';
import { randomUUID } from 'node:crypto';
import type { Actor } from '../domain/entities/actor.entity.js';
import type { CustomerAliasKind } from '../domain/entities/customer.entity.js';
import type { DoctorEntity, ProfileImageType } from '../domain/entities/customer.entity.js';
import { normalizeName } from '../domain/entities/name-normalizer.js';
import { periodsOverlap } from '../domain/entities/information-history.js';
import {
  BusinessRuleViolationError,
  ConcurrentUpdateError,
  CurrentHistoryRequiredError,
  HistoryNotFoundError,
  InvalidPeriodError,
  PeriodOverlapError,
  ValidationError,
} from '../domain/errors/domain.error.js';
import { PriceService } from './price.service.js';
import type {
  BillingAccountEntity,
  CreateBillingAccountInput,
  CreateMedicalCorporationInput,
  CustomerBillingAssignmentInput,
  MedicalCorporationEntity,
  UpdateBillingAccountInput,
  UpdateMedicalCorporationInput,
} from '../domain/entities/billing-hierarchy.entity.js';

export interface CustomerCreateInput {
  customerCode: string;
  clinicName: string;
  clinicNameKana?: string | null;
  postalCode: string;
  address: string;
  tel?: string | null;
  fax?: string | null;
  email?: string | null;
  billingCycle?: 'per_order' | 'monthly';
  closingDay?: number | null;
  paymentTerms?: string | null;
  licenseInfo?: string | null;
  note?: string | null;
  effectiveFrom: string;
  effectiveTo?: string | null;
  defaultAddress: CustomerAddressInput;
  medicalCorporationId?: string | null;
  billingAccountId?: string | null;
  billingAccountValidFrom?: string | null;
  representativeDoctorId?: string | null;
}

export interface CustomerUpdateInput {
  customerCode?: string;
  clinicName?: string;
  clinicNameKana?: string | null;
  postalCode?: string;
  address?: string;
  tel?: string | null;
  fax?: string | null;
  email?: string | null;
  billingCycle?: 'per_order' | 'monthly';
  closingDay?: number | null;
  paymentTerms?: string | null;
  licenseInfo?: string | null;
  note?: string | null;
  effectiveFrom?: string;
  effectiveTo?: string | null;
  expectedUpdatedAt?: string;
  medicalCorporationId?: string | null;
  representativeDoctorId?: string | null;
}

export interface InformationHistoryInput {
  validFrom: string;
  validTo?: string | null;
  expectedUpdatedAt?: string;
}

export interface CustomerHistoryInput extends InformationHistoryInput {
  clinicName?: string;
  postalCode?: string;
  address?: string;
  tel?: string | null;
}

export interface DoctorHistoryInput extends InformationHistoryInput {
  displayName?: string;
  address?: string | null;
  tel?: string | null;
}

export interface OrderProductItem {
  productId: string;
  productCode: string;
  productName: string;
  modelNo: string;
  specNote: string | null;
  unit: string;
  packQty: number;
  unitPrice: number | null;
  listUnitPrice: number | null;
  discountRate: number | null;
  priceSource: 'customer_price' | 'discount_rate' | 'product_new_price' | 'adjustment' | null;
  orderLineType: 'product' | 'shipping' | 'discount';
  selectable: boolean;
}

export class MasterDataService {
  private readonly priceService: PriceService;

  constructor(private readonly uow: IUnitOfWork) {
    this.priceService = new PriceService(uow);
  }

  async listCustomers(): Promise<CustomerEntity[]> {
    return this.uow.repos.customers.list();
  }

  /** 顧客画面用。大量の配送先を顧客ごとのAPI呼び出しにせず、一括で返す。 */
  async getCustomerHierarchy() {
    // DB接続数が限られる本番環境でも安全なよう、3クエリを直列で実行する。
    const customers = await this.uow.repos.customers.list();
    const billingAccounts = await this.uow.repos.billingHierarchy.listBillingAccounts();
    const addresses = await this.uow.repos.customers.listAllAddresses();
    return { customers, billingAccounts, addresses };
  }

  async searchCustomers(search:string, limit=20) {
    const normalized=normalizeName(search.trim());
    if (!search.trim()) return [];
    return this.uow.repos.customers.search(normalized, Math.min(Math.max(limit,1),20));
  }
  async listAliases(customerId:string) {
    ensureFound(await this.uow.repos.customers.findById(customerId),'顧客',customerId);
    return this.uow.repos.customers.listAliases(customerId);
  }
  async createAlias(customerId:string,input:{alias:string;aliasKind:CustomerAliasKind},actor:Actor) {
    const alias=input.alias.trim(); if(!alias) throw new ValidationError('名称を入力してください');
    const normalized=normalizeName(alias);
    return this.uow.run(async(repos)=>{
      const customer=ensureFound(await repos.customers.findById(customerId),'顧客',customerId);
      const duplicate=await repos.customers.findAliasByNormalized(normalized);
      if(duplicate && duplicate.customerId!==customerId){
        const owner=await repos.customers.findById(duplicate.customerId);
        throw new BusinessRuleViolationError(`この名称は ${owner?.clinicName ?? '別の顧客'} にも登録されています`);
      }
      const entity={id:randomUUID(),customerId,alias,aliasNormalized:normalized,aliasKind:input.aliasKind,isActive:true};
      await repos.customers.saveAlias(entity,actor.id); return entity;
    },actor);
  }
  async updateAlias(customerId:string,aliasId:string,input:{alias?:string;aliasKind?:CustomerAliasKind;isActive?:boolean},actor:Actor){
    return this.uow.run(async(repos)=>{
      ensureFound(await repos.customers.findById(customerId),'顧客',customerId);
      const current=await repos.customers.findAliasById(aliasId);
      if(!current || current.customerId!==customerId) throw new ValidationError('名称パターンが見つかりません');
      const alias=input.alias?.trim(); const normalized=alias?normalizeName(alias):undefined;
      if(normalized){ const duplicate=await repos.customers.findAliasByNormalized(normalized);
        if(duplicate && duplicate.customerId!==customerId){const owner=await repos.customers.findById(duplicate.customerId);
          throw new BusinessRuleViolationError(`この名称は ${owner?.clinicName ?? '別の顧客'} にも登録されています`);}}
      await repos.customers.updateAlias(aliasId,{...input,alias,aliasNormalized:normalized},actor.id);
      return (await repos.customers.findAliasById(aliasId))!;
    },actor);
  }

  async listCustomerAddresses(customerId: string): Promise<CustomerAddressEntity[]> {
    ensureFound(await this.uow.repos.customers.findById(customerId), '顧客', customerId);
    return this.uow.repos.customers.listAddresses(customerId);
  }

  async getCustomerProfile(customerId: string) {
    const repos = this.uow.repos;
    const customer = ensureFound(await repos.customers.findById(customerId), '顧客', customerId);
    const [doctors, images, addresses, aliases, informationHistories, currentInformation,
      billingAssignments, medicalCorporation, billingAccount] = await Promise.all([
        repos.customers.listDoctors(customerId),
        repos.customers.listCustomerImages(customerId),
        repos.customers.listAddresses(customerId),
        repos.customers.listAliases(customerId),
        repos.customers.listInformationHistories(customerId, false),
        repos.customers.resolveCurrentInformation(customerId, todayInTokyo()),
        repos.billingHierarchy.listAssignmentsByCustomer(customerId),
        customer.medicalCorporationId
          ? repos.billingHierarchy.findMedicalCorporationById(customer.medicalCorporationId)
          : Promise.resolve(null),
        customer.billingAccountId
          ? repos.billingHierarchy.findBillingAccountById(customer.billingAccountId)
          : Promise.resolve(null),
      ]);
    // 代表医師は配列の先頭ではなく representative_doctor_id で一意に決める。
    const representativeDoctor =
      (customer.representativeDoctorId
        ? doctors.find((doctor) => doctor.id === customer.representativeDoctorId)
        : null) ?? null;
    return {
      customer, doctors, representativeDoctor, medicalCorporation, billingAccount,
      billingAssignments, images, addresses, aliases, informationHistories, currentInformation,
    };
  }

  // ---- 請求先・医療法人（GAP-01） ----

  async listBillingAccounts(search?: string): Promise<BillingAccountEntity[]> {
    return this.uow.repos.billingHierarchy.listBillingAccounts(search);
  }

  async getBillingAccountDetail(id: string) {
    return ensureFound(
      await this.uow.repos.billingHierarchy.getBillingAccountDetail(id),
      '請求先',
      id,
    );
  }

  private assertBillingAccountValues(input: {
    billingCycle?: 'per_order' | 'monthly';
    closingDay?: number | null;
  }): void {
    if (
      input.billingCycle === 'monthly' &&
      (input.closingDay === null || input.closingDay === undefined)
    ) {
      throw new ValidationError('月締めの請求先は締め日を入力してください');
    }
    if (
      input.closingDay !== null &&
      input.closingDay !== undefined &&
      (!Number.isInteger(input.closingDay) || input.closingDay < 1 || input.closingDay > 31)
    ) {
      throw new ValidationError('締め日は1〜31で入力してください');
    }
  }

  async createBillingAccount(
    input: CreateBillingAccountInput,
    actor: Actor,
  ): Promise<BillingAccountEntity> {
    const billingCycle = input.billingCycle ?? 'per_order';
    this.assertBillingAccountValues({ billingCycle, closingDay: input.closingDay ?? null });
    return this.uow.run(async (repos) => {
      if (await repos.billingHierarchy.findBillingAccountByCode(input.billingCode.trim())) {
        throw new ValidationError('この請求先コードは既に登録されています', {
          billingCode: input.billingCode,
        });
      }
      const entity: BillingAccountEntity = {
        id: randomUUID(),
        billingCode: input.billingCode.trim(),
        billingName: input.billingName.trim(),
        billingNameKana: input.billingNameKana ?? null,
        contactName: input.contactName ?? null,
        email: input.email ?? null,
        postalCode: input.postalCode ?? null,
        address: input.address ?? null,
        tel: input.tel ?? null,
        billingCycle,
        closingDay: input.closingDay ?? null,
        paymentTerms: input.paymentTerms ?? null,
        invoiceAddresseeType: input.invoiceAddresseeType ?? 'billing_name',
        note: input.note ?? null,
        isActive: true,
      };
      await repos.billingHierarchy.saveBillingAccount(entity, actor.id);
      return entity;
    }, actor);
  }

  async updateBillingAccount(
    id: string,
    input: UpdateBillingAccountInput,
    actor: Actor,
  ): Promise<BillingAccountEntity> {
    return this.uow.run(async (repos) => {
      const current = ensureFound(
        await repos.billingHierarchy.findBillingAccountById(id),
        '請求先',
        id,
      );
      const nextCycle = input.billingCycle ?? current.billingCycle;
      const nextClosingDay = input.closingDay === undefined ? current.closingDay : input.closingDay;
      this.assertBillingAccountValues({ billingCycle: nextCycle, closingDay: nextClosingDay });
      if (input.billingCode !== undefined) {
        const duplicate = await repos.billingHierarchy.findBillingAccountByCode(
          input.billingCode.trim(),
        );
        if (duplicate && duplicate.id !== id) {
          throw new ValidationError('この請求先コードは既に登録されています');
        }
      }
      if (input.isActive === false) {
        const assignments = await repos.billingHierarchy.countActiveAssignmentsByBillingAccount(id);
        if (assignments > 0) {
          throw new BusinessRuleViolationError(
            '有効な院の請求先割当があるため、この請求先は無効化できません',
          );
        }
        const invoices = await repos.billingHierarchy.countIncompleteInvoicesByBillingAccount(id);
        if (invoices > 0) {
          throw new BusinessRuleViolationError(
            '未完了の請求があるため、この請求先は無効化できません',
          );
        }
      }
      await repos.billingHierarchy.updateBillingAccount(
        id,
        {
          ...input,
          billingCode: input.billingCode?.trim(),
          billingName: input.billingName?.trim(),
        },
        actor.id,
      );
      return ensureFound(await repos.billingHierarchy.findBillingAccountById(id), '請求先', id);
    }, actor);
  }

  async listMedicalCorporations(search?: string): Promise<MedicalCorporationEntity[]> {
    return this.uow.repos.billingHierarchy.listMedicalCorporations(search);
  }

  async createMedicalCorporation(
    input: CreateMedicalCorporationInput,
    actor: Actor,
  ): Promise<MedicalCorporationEntity> {
    return this.uow.run(async (repos) => {
      if (await repos.billingHierarchy.findMedicalCorporationByCode(input.corporationCode.trim())) {
        throw new ValidationError('この医療法人コードは既に登録されています', {
          corporationCode: input.corporationCode,
        });
      }
      const entity: MedicalCorporationEntity = {
        id: randomUUID(),
        corporationCode: input.corporationCode.trim(),
        corporationName: input.corporationName.trim(),
        corporationNameKana: input.corporationNameKana ?? null,
        postalCode: input.postalCode ?? null,
        address: input.address ?? null,
        tel: input.tel ?? null,
        note: input.note ?? null,
        isActive: true,
      };
      await repos.billingHierarchy.saveMedicalCorporation(entity, actor.id);
      return entity;
    }, actor);
  }

  async updateMedicalCorporation(
    id: string,
    input: UpdateMedicalCorporationInput,
    actor: Actor,
  ): Promise<MedicalCorporationEntity> {
    return this.uow.run(async (repos) => {
      ensureFound(
        await repos.billingHierarchy.findMedicalCorporationById(id),
        '医療法人',
        id,
      );
      if (input.corporationCode !== undefined) {
        const duplicate = await repos.billingHierarchy.findMedicalCorporationByCode(
          input.corporationCode.trim(),
        );
        if (duplicate && duplicate.id !== id) {
          throw new ValidationError('この医療法人コードは既に登録されています');
        }
      }
      await repos.billingHierarchy.updateMedicalCorporation(
        id,
        {
          ...input,
          corporationCode: input.corporationCode?.trim(),
          corporationName: input.corporationName?.trim(),
        },
        actor.id,
      );
      return ensureFound(
        await repos.billingHierarchy.findMedicalCorporationById(id),
        '医療法人',
        id,
      );
    }, actor);
  }

  async updateCustomerBillingAssignment(
    customerId: string,
    input: CustomerBillingAssignmentInput,
    actor: Actor,
  ) {
    const validFrom = input.validFrom ?? todayInTokyo();
    this.assertPeriod(validFrom, input.validTo ?? null);
    return this.uow.run(async (repos) => {
      ensureFound(await repos.customers.findById(customerId), '顧客', customerId);
      const account = ensureFound(
        await repos.billingHierarchy.findBillingAccountById(input.billingAccountId),
        '請求先',
        input.billingAccountId,
      );
      await repos.billingHierarchy.replaceCustomerAssignment(
        customerId,
        account.id,
        validFrom,
        input.validTo ?? null,
        actor.id,
      );
      return {
        customerId,
        billingAccountId: account.id,
        billingAccountName: account.billingName,
        validFrom,
        validTo: input.validTo ?? null,
      };
    }, actor);
  }

  private async ensureDefaultBillingAccount(
    repos: RepositoryContext,
    customer: CustomerEntity,
    actorId: string,
  ): Promise<BillingAccountEntity> {
    const code = `BA-${customer.customerCode}`;
    const existing = await repos.billingHierarchy.findBillingAccountByCode(code);
    if (existing) return existing;
    const account: BillingAccountEntity = {
      id: randomUUID(),
      billingCode: code,
      billingName: customer.clinicName,
      billingNameKana: customer.clinicNameKana,
      contactName: null,
      email: customer.email,
      postalCode: customer.postalCode,
      address: customer.address,
      tel: customer.tel,
      billingCycle: customer.billingCycle,
      closingDay: customer.closingDay,
      paymentTerms: customer.paymentTerms,
      invoiceAddresseeType: 'clinic',
      note: customer.note,
      isActive: true,
    };
    await repos.billingHierarchy.saveBillingAccount(account, actorId);
    return account;
  }

  private assertPeriod(validFrom: string, validTo: string | null | undefined): void {
    if (!isValidDateString(validFrom)) {
      throw new InvalidPeriodError('適用開始日がYYYY-MM-DD形式で入力されていません');
    }
    if (validTo !== null && validTo !== undefined) {
      if (!isValidDateString(validTo)) {
        throw new InvalidPeriodError('適用終了日がYYYY-MM-DD形式で入力されていません');
      }
      if (validTo < validFrom) {
        throw new InvalidPeriodError();
      }
    }
  }

  async createCustomer(input: CustomerCreateInput, actor: Actor): Promise<CustomerEntity> {
    this.assertPeriod(input.effectiveFrom, input.effectiveTo);
    const customerId = randomUUID();
    const now = new Date().toISOString();
    const customer: CustomerEntity = {
      id: customerId,
      customerCode: input.customerCode.trim(),
      clinicName: input.clinicName.trim(),
      clinicNameKana: input.clinicNameKana ?? null,
      postalCode: input.postalCode.trim(),
      address: input.address.trim(),
      tel: input.tel ?? null,
      fax: input.fax ?? null,
      email: input.email ?? null,
      closingDay: input.closingDay ?? null,
      paymentTerms: input.paymentTerms ?? null,
      licenseInfo: input.licenseInfo ?? null,
      note: input.note ?? null,
      customerSymbol: null,
      region: null,
      transferName: null,
      billingCycle: input.billingCycle ?? 'per_order',
      medicalCorporationId: input.medicalCorporationId ?? null,
      isActive: true,
    };
    if (!customer.customerCode) throw new ValidationError('顧客コードを入力してください');
    if (!customer.clinicName) throw new ValidationError('クリニック名を入力してください');
    if (!customer.postalCode) throw new ValidationError('郵便番号を入力してください');
    if (!customer.address) throw new ValidationError('クリニック住所を入力してください');
    if (customer.billingCycle === 'monthly' && customer.closingDay === null) {
      throw new ValidationError('月締めの場合は締め日を入力してください');
    }
    const history: CustomerInformationHistoryEntity = {
      id: randomUUID(),
      customerId,
      clinicName: customer.clinicName,
      postalCode: customer.postalCode,
      address: customer.address,
      tel: customer.tel,
      validFrom: input.effectiveFrom,
      validTo: input.effectiveTo ?? null,
      isActive: true,
      createdAt: now,
      updatedAt: now,
    };
    const address: CustomerAddressEntity = {
      id: randomUUID(),
      customerId,
      shipToName: input.defaultAddress.shipToName.trim(),
      postalCode: input.defaultAddress.postalCode.trim(),
      address: input.defaultAddress.address.trim(),
      recipient: input.defaultAddress.recipient ?? null,
      tel: input.defaultAddress.tel.trim(),
      deliveryNote: input.defaultAddress.deliveryNote ?? null,
      isDefault: true,
      isActive: true,
    };
    if (!address.shipToName) throw new ValidationError('配送先名を入力してください');
    if (!address.postalCode) throw new ValidationError('配送先の郵便番号を入力してください');
    if (!address.address) throw new ValidationError('配送先の住所を入力してください');
    if (!address.tel) throw new ValidationError('配送先の電話番号を入力してください');

    return this.uow.run(async (repos) => {
      if (await repos.customers.findByCode(customer.customerCode)) {
        throw new ValidationError('この顧客コードは既に登録されています', {
          customerCode: customer.customerCode,
        });
      }
      if (customer.medicalCorporationId) {
        const corporation = await repos.billingHierarchy.findMedicalCorporationById(
          customer.medicalCorporationId,
        );
        if (!corporation) {
          throw new ValidationError('指定した医療法人が存在しません', {
            medicalCorporationId: customer.medicalCorporationId,
          });
        }
      }
      await repos.customers.createWithHistoryAndAddress(customer, history, address, actor.id);
      // 有効な院には処理日現在で有効な請求先割当を必ず1件持たせる。
      const billingAccount = input.billingAccountId
        ? ensureFound(
            await repos.billingHierarchy.findBillingAccountById(input.billingAccountId),
            '請求先',
            input.billingAccountId,
          )
        : await this.ensureDefaultBillingAccount(repos, customer, actor.id);
      await repos.billingHierarchy.replaceCustomerAssignment(
        customerId,
        billingAccount.id,
        input.billingAccountValidFrom ?? input.effectiveFrom ?? todayInTokyo(),
        null,
        actor.id,
      );
      const normalizedName = normalizeName(customer.clinicName);
      if (!(await repos.customers.findAliasByNormalized(normalizedName))) {
        await repos.customers.saveAlias({
          id: randomUUID(),
          customerId,
          alias: customer.clinicName,
          aliasNormalized: normalizedName,
          aliasKind: 'ja',
          isActive: true,
        }, actor.id);
      }
      return customer;
    }, actor);
  }

  async updateCustomer(
    customerId: string,
    input: CustomerUpdateInput,
    actor: Actor,
  ): Promise<CustomerEntity> {
    return this.uow.run(async (repos) => {
      const current = ensureFound(await repos.customers.findById(customerId), '顧客', customerId);
      const nonHistory: Record<string, unknown> = {};
      if (input.customerCode !== undefined) nonHistory.customer_code = input.customerCode.trim();
      if (input.clinicNameKana !== undefined) nonHistory.clinic_name_kana = input.clinicNameKana;
      if (input.fax !== undefined) nonHistory.fax = input.fax;
      if (input.email !== undefined) nonHistory.email = input.email;
      if (input.billingCycle !== undefined) nonHistory.billing_cycle = input.billingCycle;
      if (input.closingDay !== undefined) nonHistory.closing_day = input.closingDay;
      if (input.paymentTerms !== undefined) nonHistory.payment_terms = input.paymentTerms;
      if (input.licenseInfo !== undefined) nonHistory.license_info = input.licenseInfo;
      if (input.note !== undefined) nonHistory.note = input.note;
      if (input.medicalCorporationId !== undefined) {
        if (input.medicalCorporationId !== null) {
          const corporation = await repos.billingHierarchy.findMedicalCorporationById(
            input.medicalCorporationId,
          );
          if (!corporation) {
            throw new ValidationError('指定した医療法人が存在しません', {
              medicalCorporationId: input.medicalCorporationId,
            });
          }
        }
        nonHistory.medical_corporation_id = input.medicalCorporationId;
      }
      if (input.representativeDoctorId !== undefined) {
        if (input.representativeDoctorId !== null) {
          const doctor = await repos.customers.findDoctor(input.representativeDoctorId);
          if (!doctor || doctor.customerId !== customerId || !doctor.isActive) {
            throw new BusinessRuleViolationError(
              '代表医師はこの院に所属する有効な医師を指定してください',
            );
          }
        }
        nonHistory.representative_doctor_id = input.representativeDoctorId;
      }
      if (input.customerCode !== undefined && nonHistory.customer_code) {
        const duplicate = await repos.customers.findByCode(String(nonHistory.customer_code));
        if (duplicate && duplicate.id !== customerId) {
          throw new ValidationError('この顧客コードは既に登録されています', {
            customerCode: input.customerCode,
          });
        }
      }
      await repos.customers.updateFields(customerId, nonHistory, actor.id);

      const nextClinicName = input.clinicName?.trim() ?? current.clinicName;
      const nextPostalCode = input.postalCode?.trim() ?? current.postalCode;
      const nextAddress = input.address?.trim() ?? current.address;
      const nextTel = input.tel === undefined ? current.tel : input.tel;
      const historyChanged =
        nextClinicName !== current.clinicName ||
        nextPostalCode !== current.postalCode ||
        nextAddress !== current.address ||
        nextTel !== current.tel;
      if (historyChanged) {
        if (!input.effectiveFrom) {
          throw new ValidationError(
            'クリニック名・住所・電話番号を変更する場合は適用開始日を入力してください',
            { effectiveFrom: '必須' },
          );
        }
        await this.insertCustomerHistory(
          repos,
          customerId,
          {
            clinicName: nextClinicName,
            postalCode: nextPostalCode,
            address: nextAddress,
            tel: nextTel,
            validFrom: input.effectiveFrom,
            validTo: input.effectiveTo ?? null,
          },
          actor,
        );
        if (nextClinicName !== current.clinicName) {
          const normalizedName = normalizeName(nextClinicName);
          const existingAlias = await repos.customers.findAliasByNormalized(normalizedName);
          if (existingAlias && existingAlias.customerId !== customerId) {
            const owner = await repos.customers.findById(existingAlias.customerId);
            throw new BusinessRuleViolationError(
              `この名称は ${owner?.clinicName ?? '別の顧客'} にも登録されています`,
            );
          }
          if (!existingAlias) {
            await repos.customers.saveAlias({
              id: randomUUID(),
              customerId,
              alias: nextClinicName,
              aliasNormalized: normalizedName,
              aliasKind: 'ja',
              isActive: true,
            }, actor.id);
          }
        }
      }
      return ensureFound(await repos.customers.findById(customerId), '顧客', customerId);
    }, actor);
  }

  async getDoctor(doctorId: string): Promise<DoctorEntity> {
    return ensureFound(await this.uow.repos.customers.findDoctor(doctorId), '医師', doctorId);
  }

  async createDoctor(customerId:string,input:{displayName:string;status?:string;displayNameKana?:string|null;department?:string|null;
    email?:string|null;tel?:string|null;birthDate?:string|null;gender?:DoctorEntity['gender'];address?:string|null;
    profile?:string|null;affiliations?:string|null;qualifications?:string|null;specialty?:string|null;
    treatmentStyle?:string|null;message?:string|null;employeeIdentifier?:string|null;employeeNumber?:string|null;
    medicalLicenseNo?:string|null;effectiveFrom?:string},actor:Actor) {
    const effectiveFrom = input.effectiveFrom ?? todayInTokyo();
    this.assertPeriod(effectiveFrom, null);
    return this.uow.run(async (repos) => {
      ensureFound(await repos.customers.findById(customerId), '顧客', customerId);
      const existingDoctors = await repos.customers.listDoctors(customerId);
      if (existingDoctors.length > 0) {
        throw new BusinessRuleViolationError('担当医師は顧客ごとに1名だけ登録できます');
      }
      const doctor: DoctorEntity = { id:randomUUID(), customerId, displayName:input.displayName,
        displayNameKana:input.displayNameKana??null,department:input.department??null,email:input.email??null,
        tel:input.tel??null,birthDate:input.birthDate??null,gender:input.gender??null,address:input.address??null,
        profile:input.profile??null,affiliations:input.affiliations??null,qualifications:input.qualifications??null,
        specialty:input.specialty??null,treatmentStyle:input.treatmentStyle??null,message:input.message??null,
        employeeIdentifier:input.employeeIdentifier??null,employeeNumber:input.employeeNumber??null,
        medicalLicenseNo:input.medicalLicenseNo??null,
        status:input.status??'稼働中',isActive:true, images:[] };
      await repos.customers.createDoctor(doctor, actor.id);
      // 医師0件だった院は最初の有効医師を代表医師にする。
      const customer = ensureFound(await repos.customers.findById(customerId), '顧客', customerId);
      if (!customer.representativeDoctorId) {
        await repos.customers.updateFields(
          customerId,
          { representative_doctor_id: doctor.id },
          actor.id,
        );
      }
      await repos.customers.createDoctorInformationHistory(
        {
          id: randomUUID(), doctorId: doctor.id, displayName: doctor.displayName,
          address: doctor.address, tel: doctor.tel, validFrom: effectiveFrom, validTo: null,
          isActive: true, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
        },
        actor.id,
      );
      return doctor;
    }, actor);
  }

  async addCustomerAddress(
    customerId: string,
    input: CustomerAddressInput,
    actor: Actor,
  ): Promise<CustomerAddressEntity> {
    return this.uow.run(async (repos) => {
      ensureFound(await repos.customers.findById(customerId), '顧客', customerId);
      const existing = await repos.customers.listAddresses(customerId);
      const name = input.shipToName.trim();
      if (existing.some((address) => address.shipToName.toLowerCase() === name.toLowerCase())) {
        throw new ValidationError('同じ配送先名が既に登録されています', { shipToName: name });
      }
      const isDefault = existing.length === 0 ? true : (input.isDefault ?? false);
      if (isDefault) {
        await repos.customers.clearDefaultAddresses(customerId, null, actor.id);
      }
      const address: CustomerAddressEntity = {
        id: randomUUID(),
        customerId,
        shipToName: name,
        postalCode: input.postalCode.trim(),
        address: input.address.trim(),
        recipient: input.recipient ?? null,
        tel: input.tel.trim(),
        deliveryNote: input.deliveryNote ?? null,
        isDefault,
        isActive: true,
      };
      await repos.customers.createAddress(address, actor.id);
      return address;
    }, actor);
  }

  async updateCustomerAddress(
    customerId: string,
    addressId: string,
    input: CustomerAddressInput,
    actor: Actor,
  ): Promise<CustomerAddressEntity> {
    return this.uow.run(async (repos) => {
      ensureFound(await repos.customers.findById(customerId), '顧客', customerId);
      const current = ensureFound(
        await repos.customers.findAddress(addressId),
        '配送先',
        addressId,
      );
      if (current.customerId !== customerId) {
        throw new ValidationError('配送先が指定した顧客に属していません', { addressId });
      }
      const existing = await repos.customers.listAddresses(customerId);
      const name = input.shipToName.trim();
      if (
        existing.some(
          (address) =>
            address.id !== addressId && address.shipToName.toLowerCase() === name.toLowerCase(),
        )
      ) {
        throw new ValidationError('同じ配送先名が既に登録されています', { shipToName: name });
      }
      if (current.isDefault && !input.isDefault) {
        throw new ValidationError(
          '既定の配送先を解除する場合は、別の配送先を既定にしてください',
          { isDefault: '既定の配送先は解除できません' },
        );
      }
      if (input.isDefault) {
        await repos.customers.clearDefaultAddresses(customerId, addressId, actor.id);
      }
      await repos.customers.updateAddress(
        addressId,
        {
          ...input,
          shipToName: name,
          postalCode: input.postalCode.trim(),
          address: input.address.trim(),
          tel: input.tel.trim(),
        },
        actor.id,
      );
      return ensureFound(await repos.customers.findAddress(addressId), '配送先', addressId);
    }, actor);
  }

  async deleteCustomerAddress(customerId: string, addressId: string, actor: Actor): Promise<void> {
    await this.uow.run(async (repos) => {
      ensureFound(await repos.customers.findById(customerId), '顧客', customerId);
      const current = ensureFound(
        await repos.customers.findAddress(addressId),
        '配送先',
        addressId,
      );
      if (current.customerId !== customerId) {
        throw new ValidationError('配送先が指定した顧客に属していません', { addressId });
      }
      if (current.isDefault) {
        throw new BusinessRuleViolationError(
          '既定の配送先は無効化できません。別の配送先を既定にしてから無効化してください',
        );
      }
      await repos.customers.deactivateAddress(addressId, actor.id);
    }, actor);
  }

  async listCustomerInformationHistories(customerId: string, includeInactive: boolean) {
    ensureFound(await this.uow.repos.customers.findById(customerId), '顧客', customerId);
    return this.uow.repos.customers.listInformationHistories(customerId, includeInactive);
  }

  async createCustomerInformationHistory(
    customerId: string,
    input: CustomerHistoryInput,
    actor: Actor,
  ) {
    this.assertPeriod(input.validFrom, input.validTo);
    return this.uow.run(async (repos) => {
      const customer = ensureFound(await repos.customers.findById(customerId), '顧客', customerId);
      const current = await repos.customers.resolveCurrentInformation(customerId, todayInTokyo());
      return this.insertCustomerHistory(
        repos,
        customerId,
        {
          clinicName: input.clinicName?.trim() ?? current?.clinicName ?? customer.clinicName,
          postalCode: input.postalCode?.trim() ?? current?.postalCode ?? customer.postalCode,
          address: input.address?.trim() ?? current?.address ?? customer.address,
          tel: input.tel === undefined ? (current?.tel ?? customer.tel) : input.tel,
          validFrom: input.validFrom,
          validTo: input.validTo ?? null,
        },
        actor,
      );
    }, actor);
  }

  async updateCustomerInformationHistory(
    customerId: string,
    historyId: string,
    input: CustomerHistoryInput,
    actor: Actor,
  ) {
    this.assertPeriod(input.validFrom, input.validTo);
    return this.uow.run(async (repos) => {
      ensureFound(await repos.customers.findById(customerId), '顧客', customerId);
      const histories = await repos.customers.listInformationHistories(customerId, true, true);
      const target = histories.find((history) => history.id === historyId);
      if (!target || target.customerId !== customerId) {
        throw new HistoryNotFoundError();
      }
      if (input.expectedUpdatedAt && input.expectedUpdatedAt !== target.updatedAt) {
        throw new ConcurrentUpdateError();
      }
      const values = {
        clinicName: input.clinicName?.trim() ?? target.clinicName,
        postalCode: input.postalCode?.trim() ?? target.postalCode,
        address: input.address?.trim() ?? target.address,
        tel: input.tel === undefined ? target.tel : input.tel,
      };
      this.ensureNoOverlap(histories, {
        id: historyId,
        validFrom: input.validFrom,
        validTo: input.validTo ?? null,
      });
      await repos.customers.updateInformationHistory(
        historyId,
        { ...values, validFrom: input.validFrom, validTo: input.validTo ?? null },
        actor.id,
      );
      await this.syncCustomerCompat(repos, customerId, todayInTokyo(), actor.id);
      return ensureFound(await repos.customers.findInformationHistory(historyId), '履歴', historyId);
    }, actor);
  }

  async deleteCustomerInformationHistory(
    customerId: string,
    historyId: string,
    actor: Actor,
  ): Promise<void> {
    await this.uow.run(async (repos) => {
      ensureFound(await repos.customers.findById(customerId), '顧客', customerId);
      const histories = await repos.customers.listInformationHistories(customerId, true, true);
      const target = histories.find((history) => history.id === historyId);
      if (!target || target.customerId !== customerId || !target.isActive) {
        throw new HistoryNotFoundError();
      }
      if ((await repos.customers.countActiveHistories(customerId)) <= 1) {
        throw new CurrentHistoryRequiredError();
      }
      await repos.customers.deactivateInformationHistory(historyId, actor.id);
      await this.syncCustomerCompat(repos, customerId, todayInTokyo(), actor.id);
    }, actor);
  }

  private ensureNoOverlap(
    histories: ReadonlyArray<{ id: string; isActive: boolean; validFrom: string; validTo: string | null }>,
    candidate: { id?: string; validFrom: string; validTo: string | null },
  ): void {
    const overlap = histories.find(
      (history) => history.isActive && history.id !== candidate.id && periodsOverlap(history, candidate),
    );
    if (overlap) {
      throw new PeriodOverlapError();
    }
  }

  private async insertCustomerHistory(
    repos: RepositoryContext,
    customerId: string,
    values: {
      clinicName: string;
      postalCode: string;
      address: string;
      tel: string | null;
      validFrom: string;
      validTo: string | null;
    },
    actor: Actor,
  ) {
    const existing = await repos.customers.listInformationHistories(customerId, true, true);
    const openPrior = existing
      .filter(
        (history) =>
          history.isActive && history.validTo === null && history.validFrom <= values.validFrom,
      )
      .sort((a, b) => b.validFrom.localeCompare(a.validFrom))[0];
    if (openPrior && openPrior.validFrom >= values.validFrom) {
      throw new PeriodOverlapError();
    }
    this.ensureNoOverlap(
      existing.filter((history) => history.id !== openPrior?.id),
      values,
    );
    if (openPrior) {
      await repos.customers.updateInformationHistory(
        openPrior.id,
        {
          clinicName: openPrior.clinicName,
          postalCode: openPrior.postalCode,
          address: openPrior.address,
          tel: openPrior.tel,
          validFrom: openPrior.validFrom,
          validTo: addDays(values.validFrom, -1),
        },
        actor.id,
      );
    }
    const history: CustomerInformationHistoryEntity = {
      id: randomUUID(),
      customerId,
      clinicName: values.clinicName,
      postalCode: values.postalCode,
      address: values.address,
      tel: values.tel,
      validFrom: values.validFrom,
      validTo: values.validTo,
      isActive: true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    await repos.customers.createInformationHistory(history, actor.id);
    await this.syncCustomerCompat(repos, customerId, todayInTokyo(), actor.id);
    return ensureFound(await repos.customers.findInformationHistory(history.id), '履歴', history.id);
  }

  private async syncCustomerCompat(
    repos: RepositoryContext,
    customerId: string,
    targetDate: string,
    actorId?: string,
  ): Promise<void> {
    const current = await repos.customers.resolveCurrentInformation(customerId, targetDate);
    if (!current) return;
    await repos.customers.updateFields(
      customerId,
      {
        clinic_name: current.clinicName,
        postal_code: current.postalCode,
        address: current.address,
        tel: current.tel,
      },
      actorId,
    );
  }

  private async insertDoctorHistory(
    repos: RepositoryContext,
    doctorId: string,
    values: {
      displayName: string;
      address: string | null;
      tel: string | null;
      validFrom: string;
      validTo: string | null;
    },
    actor: Actor,
  ) {
    const existing = await repos.customers.listDoctorInformationHistories(doctorId, true, true);
    const openPrior = existing
      .filter(
        (history) =>
          history.isActive && history.validTo === null && history.validFrom <= values.validFrom,
      )
      .sort((a, b) => b.validFrom.localeCompare(a.validFrom))[0];
    if (openPrior && openPrior.validFrom >= values.validFrom) {
      throw new PeriodOverlapError();
    }
    this.ensureNoOverlap(
      existing.filter((history) => history.id !== openPrior?.id),
      values,
    );
    if (openPrior) {
      await repos.customers.updateDoctorInformationHistory(
        openPrior.id,
        {
          displayName: openPrior.displayName,
          address: openPrior.address,
          tel: openPrior.tel,
          validFrom: openPrior.validFrom,
          validTo: addDays(values.validFrom, -1),
        },
        actor.id,
      );
    }
    const history: DoctorInformationHistoryEntity = {
      id: randomUUID(),
      doctorId,
      displayName: values.displayName,
      address: values.address,
      tel: values.tel,
      validFrom: values.validFrom,
      validTo: values.validTo,
      isActive: true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    await repos.customers.createDoctorInformationHistory(history, actor.id);
    await this.syncDoctorCompat(repos, doctorId, todayInTokyo(), actor.id);
    return ensureFound(
      await repos.customers.findDoctorInformationHistory(history.id),
      '履歴',
      history.id,
    );
  }

  private async syncDoctorCompat(
    repos: RepositoryContext,
    doctorId: string,
    targetDate: string,
    actorId?: string,
  ): Promise<void> {
    const current = await repos.customers.resolveCurrentDoctorInformation(doctorId, targetDate);
    if (!current) return;
    await repos.customers.updateDoctor(
      doctorId,
      { displayName: current.displayName, address: current.address, tel: current.tel },
      actorId,
    );
  }

  private decodeImage(input:{mimeType:string;dataBase64:string}):Buffer {
    if (!['image/jpeg','image/png','image/webp'].includes(input.mimeType)) {
      throw new ValidationError('JPEG、PNG、WebPの画像を選択してください');
    }
    const data = Buffer.from(input.dataBase64, 'base64');
    if (!data.length || data.length > 5 * 1024 * 1024) {
      throw new ValidationError('画像は1枚5MB以下にしてください');
    }
    return data;
  }

  async addCustomerImage(customerId:string,input:{title:string;fileName:string;mimeType:string;dataBase64:string},actor:Actor) {
    const data=this.decodeImage(input);
    return this.uow.run(async(repos)=>{
      ensureFound(await repos.customers.findById(customerId),'顧客',customerId);
      const image={id:randomUUID(),title:input.title,fileName:input.fileName,mimeType:input.mimeType,
        dataUrl:`data:${input.mimeType};base64,${input.dataBase64}`,createdAt:new Date().toISOString()};
      await repos.customers.addCustomerImage(customerId,image,data,actor.id); return image;
    },actor);
  }

  async addDoctorImage(doctorId:string,input:{imageType:ProfileImageType;title:string;fileName:string;mimeType:string;dataBase64:string},actor:Actor) {
    const data=this.decodeImage(input);
    return this.uow.run(async(repos)=>{
      ensureFound(await repos.customers.findDoctor(doctorId),'医師',doctorId);
      const image={id:randomUUID(),imageType:input.imageType,title:input.title,fileName:input.fileName,mimeType:input.mimeType,
        dataUrl:`data:${input.mimeType};base64,${input.dataBase64}`,createdAt:new Date().toISOString()};
      await repos.customers.addDoctorImage(doctorId,image,data,actor.id); return image;
    },actor);
  }

  async updateDoctor(
    doctorId: string,
    input: Partial<Omit<DoctorEntity, 'id' | 'customerId' | 'images'>> & {
      effectiveFrom?: string;
      effectiveTo?: string | null;
      expectedUpdatedAt?: string;
    },
    actor: Actor,
  ): Promise<DoctorEntity> {
    return this.uow.run(async (repos) => {
      const current = ensureFound(await repos.customers.findDoctor(doctorId), '医師', doctorId);
      const { effectiveFrom, effectiveTo, expectedUpdatedAt, ...changes } = input;
      void expectedUpdatedAt;
      const next = { ...current, ...changes };
      const historyChanged =
        (changes.displayName !== undefined && next.displayName !== current.displayName) ||
        (changes.address !== undefined && (next.address ?? null) !== (current.address ?? null)) ||
        (changes.tel !== undefined && (next.tel ?? null) !== (current.tel ?? null));
      await repos.customers.updateDoctor(doctorId, changes, actor.id);
      if (historyChanged) {
        if (!effectiveFrom) {
          throw new ValidationError(
            '医師名・医師住所・電話番号を変更する場合は適用開始日を入力してください',
            { effectiveFrom: '必須' },
          );
        }
        await this.insertDoctorHistory(
          repos,
          doctorId,
          {
            displayName: next.displayName,
            address: next.address ?? null,
            tel: next.tel ?? null,
            validFrom: effectiveFrom,
            validTo: effectiveTo ?? null,
          },
          actor,
        );
      }
      return ensureFound(await repos.customers.findDoctor(doctorId), '医師', doctorId);
    }, actor);
  }

  async listDoctorInformationHistories(doctorId: string, includeInactive: boolean) {
    ensureFound(await this.uow.repos.customers.findDoctor(doctorId), '医師', doctorId);
    return this.uow.repos.customers.listDoctorInformationHistories(doctorId, includeInactive);
  }

  async createDoctorInformationHistory(doctorId: string, input: DoctorHistoryInput, actor: Actor) {
    this.assertPeriod(input.validFrom, input.validTo);
    return this.uow.run(async (repos) => {
      const doctor = ensureFound(await repos.customers.findDoctor(doctorId), '医師', doctorId);
      const current = await repos.customers.resolveCurrentDoctorInformation(doctorId, todayInTokyo());
      return this.insertDoctorHistory(
        repos,
        doctorId,
        {
          displayName: input.displayName?.trim() ?? current?.displayName ?? doctor.displayName,
          address: input.address === undefined ? (current?.address ?? doctor.address) : input.address,
          tel: input.tel === undefined ? (current?.tel ?? doctor.tel) : input.tel,
          validFrom: input.validFrom,
          validTo: input.validTo ?? null,
        },
        actor,
      );
    }, actor);
  }

  async updateDoctorInformationHistory(
    doctorId: string,
    historyId: string,
    input: DoctorHistoryInput,
    actor: Actor,
  ) {
    this.assertPeriod(input.validFrom, input.validTo);
    return this.uow.run(async (repos) => {
      ensureFound(await repos.customers.findDoctor(doctorId), '医師', doctorId);
      const histories = await repos.customers.listDoctorInformationHistories(doctorId, true, true);
      const target = histories.find((history) => history.id === historyId);
      if (!target || target.doctorId !== doctorId) {
        throw new HistoryNotFoundError();
      }
      if (input.expectedUpdatedAt && input.expectedUpdatedAt !== target.updatedAt) {
        throw new ConcurrentUpdateError();
      }
      const values = {
        displayName: input.displayName?.trim() ?? target.displayName,
        address: input.address === undefined ? target.address : input.address,
        tel: input.tel === undefined ? target.tel : input.tel,
      };
      this.ensureNoOverlap(histories, {
        id: historyId,
        validFrom: input.validFrom,
        validTo: input.validTo ?? null,
      });
      await repos.customers.updateDoctorInformationHistory(
        historyId,
        { ...values, validFrom: input.validFrom, validTo: input.validTo ?? null },
        actor.id,
      );
      await this.syncDoctorCompat(repos, doctorId, todayInTokyo(), actor.id);
      return ensureFound(
        await repos.customers.findDoctorInformationHistory(historyId),
        '履歴',
        historyId,
      );
    }, actor);
  }

  async deleteDoctorInformationHistory(doctorId: string, historyId: string, actor: Actor): Promise<void> {
    await this.uow.run(async (repos) => {
      ensureFound(await repos.customers.findDoctor(doctorId), '医師', doctorId);
      const histories = await repos.customers.listDoctorInformationHistories(doctorId, true, true);
      const target = histories.find((history) => history.id === historyId);
      if (!target || target.doctorId !== doctorId || !target.isActive) {
        throw new HistoryNotFoundError();
      }
      if ((await repos.customers.countActiveDoctorHistories(doctorId)) <= 1) {
        throw new CurrentHistoryRequiredError();
      }
      await repos.customers.deactivateDoctorInformationHistory(historyId, actor.id);
      await this.syncDoctorCompat(repos, doctorId, todayInTokyo(), actor.id);
    }, actor);
  }

  async listProducts(): Promise<ProductEntity[]> {
    return this.uow.repos.products.listActive();
  }

  /** 商品検索（AIのsearchProducts Tool / 既存画面の任意検索）。 */
  async searchProducts(search: string, limit = 20): Promise<ProductEntity[]> {
    const keyword = search.trim();
    if (!keyword) return [];
    return this.uow.repos.products.search(keyword, Math.min(Math.max(limit, 1), 100));
  }

  async searchOrderProducts(input: {
    customerId: string;
    productName?: string;
    date?: string;
    limit?: number;
    offset?: number;
  }) {
    const date = input.date ?? todayInTokyo();
    if (!isValidDateString(date)) {
      throw new ValidationError('適用日がYYYY-MM-DD形式で入力されていません', { date });
    }
    const customer = ensureFound(
      await this.uow.repos.customers.findById(input.customerId),
      '顧客',
      input.customerId,
    );
    const limit = Math.min(Math.max(Math.trunc(input.limit ?? 50), 1), 100);
    const offset = Math.max(Math.trunc(input.offset ?? 0), 0);
    const page = await this.uow.repos.products.searchPage(
      input.productName?.trim() ?? '',
      limit,
      offset,
    );
    const items: OrderProductItem[] = [];
    for (const product of page.items) {
      const base = {
        productId: product.id,
        productCode: product.productCode,
        productName: product.productName,
        modelNo: product.modelNo,
        specNote: product.specNote,
        unit: product.unit,
        packQty: product.packQty,
        orderLineType: product.orderLineType ?? 'product',
      };
      try {
        const resolved = await this.priceService.resolveDetailedWith(
          this.uow.repos,
          customer.id,
          product.id,
          date,
        );
        items.push({
          ...base,
          unitPrice: resolved.unitPrice,
          listUnitPrice: resolved.listUnitPrice,
          discountRate: resolved.discountRate,
          priceSource: resolved.source,
          selectable: true,
        });
      } catch {
        items.push({
          ...base,
          unitPrice: null,
          listUnitPrice: null,
          discountRate: null,
          priceSource: null,
          selectable: false,
        });
      }
    }
    return { items, total: page.total, limit, offset, customerId: customer.id, date };
  }

  async resolvePrice(
    customerId: string,
    productId: string,
    targetDate?: string,
  ) {
    const date = targetDate ?? todayInTokyo();
    const resolved = await this.priceService.resolveDetailedWith(this.uow.repos,customerId,productId,date);
    return { ...resolved, targetDate: date };
  }
}
