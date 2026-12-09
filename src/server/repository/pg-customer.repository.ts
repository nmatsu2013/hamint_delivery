import type {
  CustomerAddressEntity,
  CustomerEntity,
  CustomerNameAliasEntity,
  CustomerSearchResult,
  DoctorEntity,
  ProfileImageEntity,
  ProfileImageType,
} from '../domain/entities/customer.entity.js';
import type { BillingCycle } from '../domain/entities/status.js';
import type { ICustomerRepository } from '../domain/repositories/customer.repository.interface.js';
import { type Queryable } from './database.js';

/**
 * normalizeName()は検索語をカタカナへ揃えるため、DB側のひらがなも同じ形に変換して比較する。
 * （「さくら美容クリニック」のような正式名称でも部分一致できるようにする）
 */
const HIRAGANA_CHARS =
  'ぁあぃいぅうぇえぉおかがきぎくぐけげこごさざしじすずせぜそぞただちぢっつづてでとどなにぬねのはばぱひびぴふぶぷへべぺほぼぽまみむめもゃやゅゆょよらりるれろゎわゐゑをん';
const KATAKANA_CHARS =
  'ァアィイゥウェエォオカガキギクグケゲコゴサザシジスズセゼソゾタダチヂッツヅテデトドナニヌネノハバパヒビピフブプヘベペホボポマミムメモャヤュユョヨラリルレロヮワヰヱヲン';

interface CustomerRow {
  id: string;
  customer_code: string;
  clinic_name: string;
  clinic_name_kana: string | null;
  postal_code: string;
  address: string;
  tel: string | null;
  fax: string | null;
  email: string | null;
  closing_day: number | null;
  payment_terms: string | null;
  license_info: string | null;
  note: string | null;
  customer_symbol: string | null;
  region: string | null;
  transfer_name: string | null;
  billing_cycle: string;
  is_active: boolean;
}

interface AddressRow {
  id: string;
  customer_id: string;
  ship_to_name: string;
  postal_code: string;
  address: string;
  recipient: string | null;
  tel: string;
  delivery_note: string | null;
  is_default: boolean;
  is_active: boolean;
}

interface DoctorRow {
  id: string; customer_id: string; customer_name?: string; display_name: string;
  display_name_kana: string | null; department: string | null; email: string | null;
  tel: string | null; birth_date: string | null; gender: DoctorEntity['gender']; address: string | null;
  profile: string | null; affiliations: string | null; qualifications: string | null;
  specialty: string | null; treatment_style: string | null; message: string | null;
  employee_identifier: string | null; employee_number: string | null; status: string; is_active: boolean;
}

interface ImageRow {
  id: string; title: string; file_name: string; mime_type: string; file_data: Buffer;
  image_type?: ProfileImageType; created_at: string;
}

function mapCustomer(row: CustomerRow): CustomerEntity {
  return {
    id: row.id,
    customerCode: row.customer_code,
    clinicName: row.clinic_name,
    clinicNameKana: row.clinic_name_kana,
    postalCode: row.postal_code,
    address: row.address,
    tel: row.tel,
    fax: row.fax,
    email: row.email,
    closingDay: row.closing_day,
    paymentTerms: row.payment_terms,
    licenseInfo: row.license_info,
    note: row.note,
    customerSymbol: row.customer_symbol,
    region: row.region,
    transferName: row.transfer_name,
    billingCycle: (row.billing_cycle === 'monthly' ? 'monthly' : 'per_order') as BillingCycle,
    isActive: row.is_active,
  };
}

function mapAddress(row: AddressRow): CustomerAddressEntity {
  return {
    id: row.id,
    customerId: row.customer_id,
    shipToName: row.ship_to_name,
    postalCode: row.postal_code,
    address: row.address,
    recipient: row.recipient,
    tel: row.tel,
    deliveryNote: row.delivery_note,
    isDefault: row.is_default,
    isActive: row.is_active,
  };
}

function mapImage(row: ImageRow): ProfileImageEntity {
  return {
    id: row.id,
    title: row.title,
    fileName: row.file_name,
    mimeType: row.mime_type,
    dataUrl: `data:${row.mime_type};base64,${row.file_data.toString('base64')}`,
    imageType: row.image_type,
    createdAt: row.created_at,
  };
}

function mapDoctor(row: DoctorRow, images: ProfileImageEntity[] = []): DoctorEntity {
  return {
    id: row.id, customerId: row.customer_id, customerName: row.customer_name,
    displayName: row.display_name, displayNameKana: row.display_name_kana,
    department: row.department, email: row.email, tel: row.tel, birthDate: row.birth_date,
    gender: row.gender, address: row.address, profile: row.profile, affiliations: row.affiliations,
    qualifications: row.qualifications, specialty: row.specialty, treatmentStyle: row.treatment_style,
    message: row.message, employeeIdentifier: row.employee_identifier, employeeNumber: row.employee_number,
    status: row.status, isActive: row.is_active, images,
  };
}

export class PgCustomerRepository implements ICustomerRepository {
  constructor(private readonly db: Queryable) {}

  async list(): Promise<CustomerEntity[]> {
    const result = await this.db.query<CustomerRow>(
      `select * from customers where is_active order by customer_code asc`,
    );
    return result.rows.map(mapCustomer);
  }

  async findById(id: string): Promise<CustomerEntity | null> {
    const result = await this.db.query<CustomerRow>(
      `select * from customers where id = $1 and is_active`,
      [id],
    );
    const row = result.rows[0];
    return row ? mapCustomer(row) : null;
  }

  async findByCode(customerCode: string): Promise<CustomerEntity | null> {
    const result = await this.db.query<CustomerRow>(
      `select * from customers where customer_code = $1 and is_active`,
      [customerCode],
    );
    const row = result.rows[0];
    return row ? mapCustomer(row) : null;
  }

  async listAddresses(customerId: string): Promise<CustomerAddressEntity[]> {
    const result = await this.db.query<AddressRow>(
      `select * from customer_addresses
       where customer_id = $1 and is_active
       order by is_default desc, ship_to_name asc`,
      [customerId],
    );
    return result.rows.map(mapAddress);
  }

  async findAddress(id: string): Promise<CustomerAddressEntity | null> {
    const result = await this.db.query<AddressRow>(
      `select * from customer_addresses where id = $1 and is_active`,
      [id],
    );
    const row = result.rows[0];
    return row ? mapAddress(row) : null;
  }

  async search(normalized: string, limit: number): Promise<CustomerSearchResult[]> {
    const result = await this.db.query<CustomerRow & { matched_alias:string|null; matched_alias_kind:'ja'|'en'|'kana'|'variant'|'transfer'|null }>(
      `select c.*, a.alias as matched_alias, a.alias_kind as matched_alias_kind
       from customers c
       left join lateral (select alias,alias_kind from customer_name_aliases
         where customer_id=c.id and is_active and alias_normalized like '%' || $1 || '%'
         order by (alias_normalized like $1 || '%') desc, alias limit 1) a on true
       where c.is_active and (
         upper(regexp_replace(translate(normalize(c.clinic_name, NFKC), '${HIRAGANA_CHARS}', '${KATAKANA_CHARS}'), '[[:space:]]', '', 'g')) like '%' || $1 || '%'
         or upper(regexp_replace(translate(normalize(coalesce(c.clinic_name_kana,''), NFKC), '${HIRAGANA_CHARS}', '${KATAKANA_CHARS}'), '[[:space:]]', '', 'g')) like '%' || $1 || '%'
         or upper(coalesce(c.customer_symbol,'')) like '%' || $1 || '%' or a.alias is not null)
       order by (upper(coalesce(c.customer_symbol,'')) like $1 || '%') desc,
         (upper(regexp_replace(translate(normalize(c.clinic_name, NFKC), '${HIRAGANA_CHARS}', '${KATAKANA_CHARS}'), '[[:space:]]', '', 'g')) like $1 || '%') desc,
         c.clinic_name asc limit $2`, [normalized,limit],
    );
    return result.rows.map((row) => ({...mapCustomer(row), matchedAlias:row.matched_alias, matchedAliasKind:row.matched_alias_kind}));
  }

  async listAliases(customerId:string):Promise<CustomerNameAliasEntity[]> {
    const result=await this.db.query<any>('select * from customer_name_aliases where customer_id=$1 order by is_active desc,alias', [customerId]);
    return result.rows.map(mapAlias);
  }
  async findAliasById(id:string):Promise<CustomerNameAliasEntity|null> {
    const result=await this.db.query<any>('select * from customer_name_aliases where id=$1',[id]);
    return result.rows[0]?mapAlias(result.rows[0]):null;
  }
  async findAliasByNormalized(normalized:string):Promise<CustomerNameAliasEntity|null> {
    const result=await this.db.query<any>('select * from customer_name_aliases where alias_normalized=$1 and is_active limit 1',[normalized]);
    return result.rows[0]?mapAlias(result.rows[0]):null;
  }
  async saveAlias(alias:CustomerNameAliasEntity, actorId?:string):Promise<void> {
    await this.db.query(`insert into customer_name_aliases
      (id,customer_id,alias,alias_normalized,alias_kind,is_active,created_by,updated_by)
      values ($1,$2,$3,$4,$5,true,$6,$6)`,[alias.id,alias.customerId,alias.alias,alias.aliasNormalized,alias.aliasKind,actorId??null]);
  }
  async updateAlias(id:string,input:{alias?:string;aliasNormalized?:string;aliasKind?:string;isActive?:boolean},actorId?:string):Promise<void> {
    await this.db.query(`update customer_name_aliases set alias=coalesce($2,alias),alias_normalized=coalesce($3,alias_normalized),
      alias_kind=coalesce($4,alias_kind),is_active=coalesce($5,is_active),updated_by=$6 where id=$1`,
      [id,input.alias??null,input.aliasNormalized??null,input.aliasKind??null,input.isActive??null,actorId??null]);
  }

  async listDoctors(customerId: string): Promise<DoctorEntity[]> {
    const result = await this.db.query<DoctorRow>(
      `select d.*, c.clinic_name as customer_name from doctors d
       join customers c on c.id=d.customer_id
       where d.customer_id=$1 and d.is_active order by d.display_name`, [customerId],
    );
    return Promise.all(result.rows.map(async (row) => mapDoctor(row, await this.listDoctorImages(row.id))));
  }

  async findDoctor(id: string): Promise<DoctorEntity | null> {
    const result = await this.db.query<DoctorRow>(
      `select d.*, c.clinic_name as customer_name from doctors d
       join customers c on c.id=d.customer_id where d.id=$1 and d.is_active`, [id],
    );
    return result.rows[0] ? mapDoctor(result.rows[0], await this.listDoctorImages(id)) : null;
  }

  async createDoctor(doctor: DoctorEntity, actorId?: string): Promise<void> {
    await this.db.query(
      `insert into doctors (id,customer_id,display_name,display_name_kana,department,email,tel,birth_date,gender,address,
       profile,affiliations,qualifications,specialty,treatment_style,message,employee_identifier,employee_number,status,created_by,updated_by)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$20)`,
      [doctor.id,doctor.customerId,doctor.displayName,doctor.displayNameKana,doctor.department,doctor.email,doctor.tel,
       doctor.birthDate,doctor.gender,doctor.address,doctor.profile,doctor.affiliations,doctor.qualifications,doctor.specialty,
       doctor.treatmentStyle,doctor.message,doctor.employeeIdentifier,doctor.employeeNumber,doctor.status,actorId??null],
    );
  }

  async listCustomerImages(customerId: string): Promise<ProfileImageEntity[]> {
    const result = await this.db.query<ImageRow>(
      'select * from customer_profile_images where customer_id=$1 order by created_at desc', [customerId],
    );
    return result.rows.map(mapImage);
  }

  private async listDoctorImages(doctorId: string): Promise<ProfileImageEntity[]> {
    const result = await this.db.query<ImageRow>(
      'select * from doctor_profile_images where doctor_id=$1 order by image_type,created_at desc', [doctorId],
    );
    return result.rows.map(mapImage);
  }

  async addCustomerImage(customerId:string,image:ProfileImageEntity,data:Buffer,actorId?:string):Promise<void> {
    await this.db.query(
      `insert into customer_profile_images (id,customer_id,title,file_name,mime_type,file_data,created_by)
       values ($1,$2,$3,$4,$5,$6,$7)`,
      [image.id,customerId,image.title,image.fileName,image.mimeType,data,actorId??null],
    );
  }

  async addDoctorImage(doctorId:string,image:ProfileImageEntity & {imageType:ProfileImageType},data:Buffer,actorId?:string):Promise<void> {
    await this.db.query(
      `insert into doctor_profile_images (id,doctor_id,image_type,title,file_name,mime_type,file_data,created_by)
       values ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [image.id,doctorId,image.imageType,image.title,image.fileName,image.mimeType,data,actorId??null],
    );
  }
}

function mapAlias(row:any):CustomerNameAliasEntity {
  return {id:row.id,customerId:row.customer_id,alias:row.alias,aliasNormalized:row.alias_normalized,
    aliasKind:row.alias_kind,isActive:row.is_active};
}
