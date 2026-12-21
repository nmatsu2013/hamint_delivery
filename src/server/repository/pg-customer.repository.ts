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
  medical_corporation_id?: string | null;
  representative_doctor_id?: string | null;
  is_active: boolean;
  /** 履歴テーブルから解決した現在値（存在しなければ互換列を使う） */
  history_clinic_name?: string | null;
  history_postal_code?: string | null;
  history_address?: string | null;
  history_tel?: string | null;
  medical_corporation_name?: string | null;
  billing_account_id?: string | null;
  billing_account_name?: string | null;
}

interface CustomerHistoryRow {
  id: string;
  customer_id: string;
  clinic_name: string;
  postal_code: string;
  address: string;
  tel: string | null;
  valid_from: string;
  valid_to: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

interface DoctorHistoryRow {
  id: string;
  doctor_id: string;
  display_name: string;
  address: string | null;
  tel: string | null;
  valid_from: string;
  valid_to: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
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
  employee_identifier: string | null; employee_number: string | null;
  medical_license_no: string | null; status: string; is_active: boolean;
}

interface ImageRow {
  id: string; title: string; file_name: string; mime_type: string; file_data: Buffer;
  image_type?: ProfileImageType; created_at: string;
}

function mapCustomer(row: CustomerRow): CustomerEntity {
  return {
    id: row.id,
    customerCode: row.customer_code,
    clinicName: row.history_clinic_name ?? row.clinic_name,
    clinicNameKana: row.clinic_name_kana,
    postalCode: row.history_postal_code ?? row.postal_code,
    address: row.history_address ?? row.address,
    tel: row.history_tel ?? row.tel,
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
    medicalCorporationId: row.medical_corporation_id ?? null,
    medicalCorporationName: row.medical_corporation_name ?? null,
    representativeDoctorId: row.representative_doctor_id ?? null,
    billingAccountId: row.billing_account_id ?? null,
    billingAccountName: row.billing_account_name ?? null,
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
    medicalLicenseNo: row.medical_license_no ?? null,
    status: row.status, isActive: row.is_active, images,
  };
}

function mapCustomerHistory(row: CustomerHistoryRow): CustomerInformationHistoryEntity {
  return {
    id: row.id,
    customerId: row.customer_id,
    clinicName: row.clinic_name,
    postalCode: row.postal_code,
    address: row.address,
    tel: row.tel,
    validFrom: row.valid_from,
    validTo: row.valid_to,
    isActive: row.is_active,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapDoctorHistory(row: DoctorHistoryRow): DoctorInformationHistoryEntity {
  return {
    id: row.id,
    doctorId: row.doctor_id,
    displayName: row.display_name,
    address: row.address,
    tel: row.tel,
    validFrom: row.valid_from,
    validTo: row.valid_to,
    isActive: row.is_active,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/** 対象日（日本時間の当日）に有効な顧客情報を互換列へ重ねる。 */
const CUSTOMER_HISTORY_LATERAL = `
  left join lateral (
    select h.clinic_name, h.postal_code, h.address, h.tel
    from customer_information_histories h
    where h.customer_id = c.id and h.is_active
      and h.valid_from <= (now() at time zone 'Asia/Tokyo')::date
      and (h.valid_to is null or h.valid_to >= (now() at time zone 'Asia/Tokyo')::date)
    order by h.valid_from desc
    limit 1
  ) hi on true
`;
const CUSTOMER_HISTORY_SELECT = `
  hi.clinic_name as history_clinic_name, hi.postal_code as history_postal_code,
  hi.address as history_address, hi.tel as history_tel
`;

/** 医療法人と現在有効な請求先割当を顧客へ付与する。 */
const CUSTOMER_HIERARCHY_LATERAL = `
  left join medical_corporations mc on mc.id = c.medical_corporation_id
  left join lateral (
    select a.billing_account_id, ba.billing_name
    from customer_billing_assignments a
    join billing_accounts ba on ba.id = a.billing_account_id and ba.is_active
    where a.customer_id = c.id and a.is_active
      and a.valid_from <= (now() at time zone 'Asia/Tokyo')::date
      and (a.valid_to is null or a.valid_to >= (now() at time zone 'Asia/Tokyo')::date)
    order by a.valid_from desc
    limit 1
  ) baa on true
`;
const CUSTOMER_HIERARCHY_SELECT = `
  mc.corporation_name as medical_corporation_name,
  baa.billing_account_id as billing_account_id,
  baa.billing_name as billing_account_name
`;

export class PgCustomerRepository implements ICustomerRepository {
  constructor(private readonly db: Queryable) {}

  async list(): Promise<CustomerEntity[]> {
    const result = await this.db.query<CustomerRow>(
      `select c.*, ${CUSTOMER_HISTORY_SELECT}, ${CUSTOMER_HIERARCHY_SELECT}
       from customers c
       ${CUSTOMER_HISTORY_LATERAL}
       ${CUSTOMER_HIERARCHY_LATERAL}
       where c.is_active order by c.customer_code asc`,
    );
    return result.rows.map(mapCustomer);
  }

  async findById(id: string): Promise<CustomerEntity | null> {
    const result = await this.db.query<CustomerRow>(
      `select c.*, ${CUSTOMER_HISTORY_SELECT}, ${CUSTOMER_HIERARCHY_SELECT}
       from customers c
       ${CUSTOMER_HISTORY_LATERAL}
       ${CUSTOMER_HIERARCHY_LATERAL}
       where c.id = $1 and c.is_active`,
      [id],
    );
    const row = result.rows[0];
    return row ? mapCustomer(row) : null;
  }

  async findByCode(customerCode: string): Promise<CustomerEntity | null> {
    const result = await this.db.query<CustomerRow>(
      `select c.*, ${CUSTOMER_HIERARCHY_SELECT}
       from customers c
       ${CUSTOMER_HIERARCHY_LATERAL}
       where c.customer_code = $1 and c.is_active`,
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

  async listAllAddresses(): Promise<CustomerAddressEntity[]> {
    const result = await this.db.query<AddressRow>(
      `select * from customer_addresses
       where is_active
       order by customer_id, is_default desc, ship_to_name asc`,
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
      `select c.*, a.alias as matched_alias, a.alias_kind as matched_alias_kind, ${CUSTOMER_HISTORY_SELECT}, ${CUSTOMER_HIERARCHY_SELECT}
       from customers c
       ${CUSTOMER_HISTORY_LATERAL}
       ${CUSTOMER_HIERARCHY_LATERAL}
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
       profile,affiliations,qualifications,specialty,treatment_style,message,employee_identifier,employee_number,medical_license_no,status,created_by,updated_by)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$21)`,
      [doctor.id,doctor.customerId,doctor.displayName,doctor.displayNameKana,doctor.department,doctor.email,doctor.tel,
       doctor.birthDate,doctor.gender,doctor.address,doctor.profile,doctor.affiliations,doctor.qualifications,doctor.specialty,
       doctor.treatmentStyle,doctor.message,doctor.employeeIdentifier,doctor.employeeNumber,doctor.medicalLicenseNo,doctor.status,actorId??null],
    );
  }

  async updateDoctor(id: string, input: Partial<DoctorEntity>, actorId?: string): Promise<void> {
    const columns: Record<string, string> = {
      displayName: 'display_name', displayNameKana: 'display_name_kana', department: 'department',
      email: 'email', tel: 'tel', birthDate: 'birth_date', gender: 'gender', address: 'address',
      profile: 'profile', affiliations: 'affiliations', qualifications: 'qualifications',
      specialty: 'specialty', treatmentStyle: 'treatment_style', message: 'message',
      employeeIdentifier: 'employee_identifier', employeeNumber: 'employee_number',
      medicalLicenseNo: 'medical_license_no',
      status: 'status', isActive: 'is_active',
    };
    const entries = Object.entries(input).filter(([key, value]) => columns[key] !== undefined && value !== undefined);
    if (entries.length === 0) return;
    const params: unknown[] = entries.map(([, value]) => value);
    const assignments = entries.map(([key], index) => `${columns[key]} = $${index + 1}`);
    params.push(actorId ?? null);
    assignments.push(`updated_by = $${params.length}`);
    params.push(id);
    await this.db.query(`update doctors set ${assignments.join(', ')} where id = $${params.length}`, params);
  }

  async createWithHistoryAndAddress(
    customer: CustomerEntity,
    history: CustomerInformationHistoryEntity,
    address: CustomerAddressEntity,
    actorId?: string,
  ): Promise<void> {
    await this.db.query(
      `insert into customers (id,customer_code,clinic_name,clinic_name_kana,postal_code,address,tel,fax,email,
         closing_day,payment_terms,license_info,note,customer_symbol,region,transfer_name,billing_cycle,
         medical_corporation_id,created_by,updated_by)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$19)`,
      [customer.id, customer.customerCode, customer.clinicName, customer.clinicNameKana, customer.postalCode,
       customer.address, customer.tel, customer.fax, customer.email, customer.closingDay, customer.paymentTerms,
       customer.licenseInfo, customer.note, customer.customerSymbol, customer.region, customer.transferName,
       customer.billingCycle, customer.medicalCorporationId ?? null, actorId ?? null],
    );
    await this.createInformationHistory(history, actorId);
    await this.createAddress(address, actorId);
  }

  async updateFields(id: string, values: Record<string, unknown>, actorId?: string): Promise<void> {
    const allowed = new Set(['customer_code','clinic_name','clinic_name_kana','postal_code','address','tel','fax',
      'email','closing_day','payment_terms','license_info','note','customer_symbol','region','transfer_name',
      'billing_cycle','is_active','medical_corporation_id','representative_doctor_id']);
    const entries = Object.entries(values).filter(([key, value]) => allowed.has(key) && value !== undefined);
    if (entries.length === 0) return;
    const params: unknown[] = entries.map(([, value]) => value);
    const assignments = entries.map(([key], index) => `${key} = $${index + 1}`);
    params.push(actorId ?? null);
    assignments.push(`updated_by = $${params.length}`);
    params.push(id);
    await this.db.query(`update customers set ${assignments.join(', ')} where id = $${params.length}`, params);
  }

  async createAddress(address: CustomerAddressEntity, actorId?: string): Promise<void> {
    await this.db.query(
      `insert into customer_addresses
         (id,customer_id,ship_to_name,postal_code,address,recipient,tel,delivery_note,is_default,is_active,created_by,updated_by)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$11)`,
      [address.id, address.customerId, address.shipToName, address.postalCode, address.address,
       address.recipient, address.tel, address.deliveryNote, address.isDefault, address.isActive, actorId ?? null],
    );
  }

  async updateAddress(id: string, input: CustomerAddressInput, actorId?: string): Promise<void> {
    await this.db.query(
      `update customer_addresses set ship_to_name=$2,postal_code=$3,address=$4,recipient=$5,tel=$6,
         delivery_note=$7,is_default=$8,updated_by=$9 where id=$1 and is_active`,
      [id, input.shipToName, input.postalCode, input.address, input.recipient, input.tel,
       input.deliveryNote, input.isDefault ?? false, actorId ?? null],
    );
  }

  async deactivateAddress(id: string, actorId?: string): Promise<void> {
    await this.db.query(
      `update customer_addresses set is_active=false,is_default=false,updated_by=$2 where id=$1`,
      [id, actorId ?? null],
    );
  }

  async clearDefaultAddresses(customerId: string, exceptId: string | null, actorId?: string): Promise<void> {
    await this.db.query(
      `update customer_addresses set is_default=false,updated_by=$3
       where customer_id=$1 and is_active and is_default and ($2::uuid is null or id <> $2::uuid)`,
      [customerId, exceptId, actorId ?? null],
    );
  }

  async countActiveHistories(customerId: string): Promise<number> {
    const result = await this.db.query<{ total: string }>(
      `select count(*) as total from customer_information_histories where customer_id=$1 and is_active`,
      [customerId],
    );
    return Number(result.rows[0]?.total ?? 0);
  }

  async resolveCurrentInformation(customerId: string, targetDate: string): Promise<CustomerInformationValues | null> {
    const result = await this.db.query<CustomerHistoryRow>(
      `select * from customer_information_histories
       where customer_id=$1 and is_active and valid_from <= $2::date
         and (valid_to is null or valid_to >= $2::date)
       order by valid_from desc limit 1`,
      [customerId, targetDate],
    );
    const row = result.rows[0];
    return row ? { clinicName: row.clinic_name, postalCode: row.postal_code, address: row.address, tel: row.tel } : null;
  }

  async listInformationHistories(
    customerId: string,
    includeInactive: boolean,
    lock = false,
  ): Promise<CustomerInformationHistoryEntity[]> {
    const result = await this.db.query<CustomerHistoryRow>(
      `select * from customer_information_histories where customer_id=$1
       ${includeInactive ? '' : 'and is_active'} order by valid_from desc, created_at desc
       ${lock ? 'for update' : ''}`,
      [customerId],
    );
    return result.rows.map(mapCustomerHistory);
  }

  async findInformationHistory(id: string): Promise<CustomerInformationHistoryEntity | null> {
    const result = await this.db.query<CustomerHistoryRow>(
      `select * from customer_information_histories where id=$1`,
      [id],
    );
    return result.rows[0] ? mapCustomerHistory(result.rows[0]) : null;
  }

  async createInformationHistory(history: CustomerInformationHistoryEntity, actorId?: string): Promise<void> {
    await this.db.query(
      `insert into customer_information_histories
         (id,customer_id,clinic_name,postal_code,address,tel,valid_from,valid_to,is_active,created_by,updated_by)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$10)`,
      [history.id, history.customerId, history.clinicName, history.postalCode, history.address, history.tel,
       history.validFrom, history.validTo, history.isActive, actorId ?? null],
    );
  }

  async updateInformationHistory(
    id: string,
    values: Partial<CustomerInformationValues> & { validFrom: string; validTo: string | null; isActive?: boolean },
    actorId?: string,
  ): Promise<void> {
    await this.db.query(
      `update customer_information_histories set
         clinic_name=coalesce($2,clinic_name), postal_code=coalesce($3,postal_code),
         address=coalesce($4,address), tel=$5, valid_from=$6, valid_to=$7,
         is_active=coalesce($8,is_active), updated_by=$9
       where id=$1`,
      [id, values.clinicName ?? null, values.postalCode ?? null, values.address ?? null,
       values.tel === undefined ? null : values.tel, values.validFrom, values.validTo,
       values.isActive ?? null, actorId ?? null],
    );
  }

  async deactivateInformationHistory(id: string, actorId?: string): Promise<void> {
    await this.db.query(
      `update customer_information_histories set is_active=false,updated_by=$2 where id=$1`,
      [id, actorId ?? null],
    );
  }

  async countActiveDoctorHistories(doctorId: string): Promise<number> {
    const result = await this.db.query<{ total: string }>(
      `select count(*) as total from doctor_information_histories where doctor_id=$1 and is_active`,
      [doctorId],
    );
    return Number(result.rows[0]?.total ?? 0);
  }

  async resolveCurrentDoctorInformation(doctorId: string, targetDate: string): Promise<DoctorInformationValues | null> {
    const result = await this.db.query<DoctorHistoryRow>(
      `select * from doctor_information_histories
       where doctor_id=$1 and is_active and valid_from <= $2::date
         and (valid_to is null or valid_to >= $2::date)
       order by valid_from desc limit 1`,
      [doctorId, targetDate],
    );
    const row = result.rows[0];
    return row ? { displayName: row.display_name, address: row.address, tel: row.tel } : null;
  }

  async listDoctorInformationHistories(
    doctorId: string,
    includeInactive: boolean,
    lock = false,
  ): Promise<DoctorInformationHistoryEntity[]> {
    const result = await this.db.query<DoctorHistoryRow>(
      `select * from doctor_information_histories where doctor_id=$1
       ${includeInactive ? '' : 'and is_active'} order by valid_from desc, created_at desc
       ${lock ? 'for update' : ''}`,
      [doctorId],
    );
    return result.rows.map(mapDoctorHistory);
  }

  async findDoctorInformationHistory(id: string): Promise<DoctorInformationHistoryEntity | null> {
    const result = await this.db.query<DoctorHistoryRow>(
      `select * from doctor_information_histories where id=$1`,
      [id],
    );
    return result.rows[0] ? mapDoctorHistory(result.rows[0]) : null;
  }

  async createDoctorInformationHistory(history: DoctorInformationHistoryEntity, actorId?: string): Promise<void> {
    await this.db.query(
      `insert into doctor_information_histories
         (id,doctor_id,display_name,address,tel,valid_from,valid_to,is_active,created_by,updated_by)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$9)`,
      [history.id, history.doctorId, history.displayName, history.address, history.tel,
       history.validFrom, history.validTo, history.isActive, actorId ?? null],
    );
  }

  async updateDoctorInformationHistory(
    id: string,
    values: Partial<DoctorInformationValues> & { validFrom: string; validTo: string | null; isActive?: boolean },
    actorId?: string,
  ): Promise<void> {
    await this.db.query(
      `update doctor_information_histories set
         display_name=coalesce($2,display_name), address=$3, tel=$4, valid_from=$5, valid_to=$6,
         is_active=coalesce($7,is_active), updated_by=$8
       where id=$1`,
      [id, values.displayName ?? null, values.address === undefined ? null : values.address,
       values.tel === undefined ? null : values.tel, values.validFrom, values.validTo,
       values.isActive ?? null, actorId ?? null],
    );
  }

  async deactivateDoctorInformationHistory(id: string, actorId?: string): Promise<void> {
    await this.db.query(
      `update doctor_information_histories set is_active=false,updated_by=$2 where id=$1`,
      [id, actorId ?? null],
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
