import type {
  CustomerAddressEntity,
  CustomerEntity,
} from '../domain/entities/customer.entity.js';
import type { ProductEntity } from '../domain/entities/product.entity.js';
import type { IUnitOfWork } from '../domain/repositories/unit-of-work.interface.js';
import { todayInTokyo } from '../config/date.js';
import { ensureFound } from './service-support.js';
import { randomUUID } from 'node:crypto';
import type { Actor } from '../domain/entities/actor.entity.js';
import type { CustomerAliasKind } from '../domain/entities/customer.entity.js';
import type { DoctorEntity, ProfileImageType } from '../domain/entities/customer.entity.js';
import { normalizeName } from '../domain/entities/name-normalizer.js';
import { BusinessRuleViolationError, ValidationError } from '../domain/errors/domain.error.js';
import { PriceService } from './price.service.js';

export class MasterDataService {
  private readonly priceService: PriceService;

  constructor(private readonly uow: IUnitOfWork) {
    this.priceService = new PriceService(uow);
  }

  async listCustomers(): Promise<CustomerEntity[]> {
    return this.uow.repos.customers.list();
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
    const customer = ensureFound(await this.uow.repos.customers.findById(customerId), '顧客', customerId);
    const [doctors, images, addresses, aliases] = await Promise.all([
      this.uow.repos.customers.listDoctors(customerId),
      this.uow.repos.customers.listCustomerImages(customerId),
      this.uow.repos.customers.listAddresses(customerId),
      this.uow.repos.customers.listAliases(customerId),
    ]);
    return { customer, doctors, images, addresses, aliases };
  }

  async getDoctor(doctorId: string): Promise<DoctorEntity> {
    return ensureFound(await this.uow.repos.customers.findDoctor(doctorId), '医師', doctorId);
  }

  async createDoctor(customerId:string,input:{displayName:string;status?:string;displayNameKana?:string|null;department?:string|null;
    email?:string|null;tel?:string|null;birthDate?:string|null;gender?:DoctorEntity['gender'];address?:string|null;
    profile?:string|null;affiliations?:string|null;qualifications?:string|null;specialty?:string|null;
    treatmentStyle?:string|null;message?:string|null;employeeIdentifier?:string|null;employeeNumber?:string|null},actor:Actor) {
    return this.uow.run(async (repos) => {
      ensureFound(await repos.customers.findById(customerId), '顧客', customerId);
      const doctor: DoctorEntity = { id:randomUUID(), customerId, displayName:input.displayName,
        displayNameKana:input.displayNameKana??null,department:input.department??null,email:input.email??null,
        tel:input.tel??null,birthDate:input.birthDate??null,gender:input.gender??null,address:input.address??null,
        profile:input.profile??null,affiliations:input.affiliations??null,qualifications:input.qualifications??null,
        specialty:input.specialty??null,treatmentStyle:input.treatmentStyle??null,message:input.message??null,
        employeeIdentifier:input.employeeIdentifier??null,employeeNumber:input.employeeNumber??null,
        status:input.status??'稼働中',isActive:true, images:[] };
      await repos.customers.createDoctor(doctor, actor.id);
      return doctor;
    }, actor);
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

  async listProducts(): Promise<ProductEntity[]> {
    return this.uow.repos.products.listActive();
  }

  /** 商品検索（AIのsearchProducts Tool / 既存画面の任意検索）。 */
  async searchProducts(search: string, limit = 20): Promise<ProductEntity[]> {
    const keyword = search.trim();
    if (!keyword) return [];
    return this.uow.repos.products.search(keyword, Math.min(Math.max(limit, 1), 100));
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
