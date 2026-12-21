import type {
  BillingAccountDetail,
  BillingAccountEntity,
  CustomerBillingAssignmentEntity,
  MedicalCorporationEntity,
  UpdateBillingAccountInput,
  UpdateMedicalCorporationInput,
} from '../entities/billing-hierarchy.entity.js';

export interface IBillingHierarchyRepository {
  listBillingAccounts(search?: string): Promise<BillingAccountEntity[]>;
  findBillingAccountById(id: string): Promise<BillingAccountEntity | null>;
  findBillingAccountByCode(code: string): Promise<BillingAccountEntity | null>;
  saveBillingAccount(account: BillingAccountEntity, actorId?: string): Promise<void>;
  updateBillingAccount(
    id: string,
    input: UpdateBillingAccountInput,
    actorId?: string,
  ): Promise<void>;
  getBillingAccountDetail(id: string): Promise<BillingAccountDetail | null>;

  listMedicalCorporations(search?: string): Promise<MedicalCorporationEntity[]>;
  findMedicalCorporationById(id: string): Promise<MedicalCorporationEntity | null>;
  findMedicalCorporationByCode(code: string): Promise<MedicalCorporationEntity | null>;
  saveMedicalCorporation(
    corporation: MedicalCorporationEntity,
    actorId?: string,
  ): Promise<void>;
  updateMedicalCorporation(
    id: string,
    input: UpdateMedicalCorporationInput,
    actorId?: string,
  ): Promise<void>;

  findCurrentAssignmentByCustomer(
    customerId: string,
    date: string,
  ): Promise<CustomerBillingAssignmentEntity | null>;
  listAssignmentsByCustomer(customerId: string): Promise<CustomerBillingAssignmentEntity[]>;
  listAssignmentsByBillingAccount(
    billingAccountId: string,
    date: string,
  ): Promise<CustomerBillingAssignmentEntity[]>;
  replaceCustomerAssignment(
    customerId: string,
    billingAccountId: string,
    validFrom: string,
    validTo: string | null,
    actorId?: string,
  ): Promise<void>;
  countActiveAssignmentsByBillingAccount(billingAccountId: string): Promise<number>;
  countIncompleteInvoicesByBillingAccount(billingAccountId: string): Promise<number>;
}
