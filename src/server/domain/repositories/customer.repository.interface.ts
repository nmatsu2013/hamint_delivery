import type {
  CustomerAddressEntity,
  CustomerAddressInput,
  CustomerEntity,
  CustomerInformationHistoryEntity,
  CustomerInformationValues,
  CustomerNameAliasEntity,
  CustomerSearchResult,
  DoctorEntity,
  DoctorInformationHistoryEntity,
  DoctorInformationValues,
  ProfileImageEntity,
  ProfileImageType,
} from '../entities/customer.entity.js';

export interface ICustomerRepository {
  list(): Promise<CustomerEntity[]>;
  findById(id: string): Promise<CustomerEntity | null>;
  findByCode(customerCode: string): Promise<CustomerEntity | null>;
  listAllAddresses(): Promise<CustomerAddressEntity[]>;
  listAddresses(customerId: string): Promise<CustomerAddressEntity[]>;
  findAddress(id: string): Promise<CustomerAddressEntity | null>;
  search(normalized: string, limit: number): Promise<CustomerSearchResult[]>;
  listAliases(customerId: string): Promise<CustomerNameAliasEntity[]>;
  findAliasById(id: string): Promise<CustomerNameAliasEntity | null>;
  findAliasByNormalized(normalized: string): Promise<CustomerNameAliasEntity | null>;
  saveAlias(alias: CustomerNameAliasEntity, actorId?: string): Promise<void>;
  updateAlias(id: string, input: { alias?:string; aliasNormalized?:string; aliasKind?:string; isActive?:boolean }, actorId?:string): Promise<void>;
  listDoctors(customerId: string): Promise<DoctorEntity[]>;
  findDoctor(id: string): Promise<DoctorEntity | null>;
  createDoctor(doctor: DoctorEntity, actorId?: string): Promise<void>;
  updateDoctor(id: string, input: Partial<DoctorEntity>, actorId?: string): Promise<void>;

  /** 顧客・初回履歴・初回配送先の一括登録（同一トランザクション内で呼ぶ）。 */
  createWithHistoryAndAddress(
    customer: CustomerEntity,
    history: CustomerInformationHistoryEntity,
    address: CustomerAddressEntity,
    actorId?: string,
  ): Promise<void>;
  updateFields(id: string, values: Record<string, unknown>, actorId?: string): Promise<void>;
  createAddress(address: CustomerAddressEntity, actorId?: string): Promise<void>;
  updateAddress(id: string, input: CustomerAddressInput, actorId?: string): Promise<void>;
  deactivateAddress(id: string, actorId?: string): Promise<void>;
  clearDefaultAddresses(customerId: string, exceptId: string | null, actorId?: string): Promise<void>;
  countActiveHistories(customerId: string): Promise<number>;

  /** 対象日時点で有効な顧客情報（履歴優先、無ければ互換列）。 */
  resolveCurrentInformation(customerId: string, targetDate: string): Promise<CustomerInformationValues | null>;
  listInformationHistories(
    customerId: string,
    includeInactive: boolean,
    lock?: boolean,
  ): Promise<CustomerInformationHistoryEntity[]>;
  findInformationHistory(id: string): Promise<CustomerInformationHistoryEntity | null>;
  createInformationHistory(history: CustomerInformationHistoryEntity, actorId?: string): Promise<void>;
  updateInformationHistory(
    id: string,
    values: Partial<CustomerInformationValues> & { validFrom: string; validTo: string | null; isActive?: boolean },
    actorId?: string,
  ): Promise<void>;
  deactivateInformationHistory(id: string, actorId?: string): Promise<void>;
  countActiveDoctorHistories(doctorId: string): Promise<number>;
  resolveCurrentDoctorInformation(doctorId: string, targetDate: string): Promise<DoctorInformationValues | null>;
  listDoctorInformationHistories(
    doctorId: string,
    includeInactive: boolean,
    lock?: boolean,
  ): Promise<DoctorInformationHistoryEntity[]>;
  findDoctorInformationHistory(id: string): Promise<DoctorInformationHistoryEntity | null>;
  createDoctorInformationHistory(history: DoctorInformationHistoryEntity, actorId?: string): Promise<void>;
  updateDoctorInformationHistory(
    id: string,
    values: Partial<DoctorInformationValues> & { validFrom: string; validTo: string | null; isActive?: boolean },
    actorId?: string,
  ): Promise<void>;
  deactivateDoctorInformationHistory(id: string, actorId?: string): Promise<void>;
  listCustomerImages(customerId: string): Promise<ProfileImageEntity[]>;
  addCustomerImage(customerId: string, image: ProfileImageEntity, data: Buffer, actorId?: string): Promise<void>;
  addDoctorImage(doctorId: string, image: ProfileImageEntity & { imageType: ProfileImageType }, data: Buffer, actorId?: string): Promise<void>;
}
