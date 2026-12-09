import type { CustomerAddressEntity, CustomerEntity, CustomerNameAliasEntity, CustomerSearchResult, DoctorEntity, ProfileImageEntity, ProfileImageType } from '../entities/customer.entity.js';

export interface ICustomerRepository {
  list(): Promise<CustomerEntity[]>;
  findById(id: string): Promise<CustomerEntity | null>;
  findByCode(customerCode: string): Promise<CustomerEntity | null>;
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
  listCustomerImages(customerId: string): Promise<ProfileImageEntity[]>;
  addCustomerImage(customerId: string, image: ProfileImageEntity, data: Buffer, actorId?: string): Promise<void>;
  addDoctorImage(doctorId: string, image: ProfileImageEntity & { imageType: ProfileImageType }, data: Buffer, actorId?: string): Promise<void>;
}
