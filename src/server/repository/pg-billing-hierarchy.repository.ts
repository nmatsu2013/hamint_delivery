import type {
  BillingAccountDetail,
  BillingAccountEntity,
  CustomerBillingAssignmentEntity,
  InvoiceAddresseeType,
  MedicalCorporationEntity,
  UpdateBillingAccountInput,
  UpdateMedicalCorporationInput,
} from '../domain/entities/billing-hierarchy.entity.js';
import type { BillingCycle } from '../domain/entities/status.js';
import type { IBillingHierarchyRepository } from '../domain/repositories/billing-hierarchy.repository.interface.js';
import { buildPartialUpdate } from './sql-support.js';
import { toNumber, type Queryable } from './database.js';

interface BillingAccountRow {
  id: string;
  billing_code: string;
  billing_name: string;
  billing_name_kana: string | null;
  contact_name: string | null;
  email: string | null;
  postal_code: string | null;
  address: string | null;
  tel: string | null;
  billing_cycle: string;
  closing_day: number | null;
  payment_terms: string | null;
  invoice_addressee_type: string;
  note: string | null;
  is_active: boolean;
}

interface MedicalCorporationRow {
  id: string;
  corporation_code: string;
  corporation_name: string;
  corporation_name_kana: string | null;
  postal_code: string | null;
  address: string | null;
  tel: string | null;
  note: string | null;
  is_active: boolean;
}

interface AssignmentRow {
  id: string;
  customer_id: string;
  billing_account_id: string;
  billing_account_name?: string | null;
  valid_from: string;
  valid_to: string | null;
  is_active: boolean;
}

function mapBillingAccount(row: BillingAccountRow): BillingAccountEntity {
  return {
    id: row.id,
    billingCode: row.billing_code,
    billingName: row.billing_name,
    billingNameKana: row.billing_name_kana,
    contactName: row.contact_name,
    email: row.email,
    postalCode: row.postal_code,
    address: row.address,
    tel: row.tel,
    billingCycle: (row.billing_cycle === 'monthly' ? 'monthly' : 'per_order') as BillingCycle,
    closingDay: row.closing_day,
    paymentTerms: row.payment_terms,
    invoiceAddresseeType: row.invoice_addressee_type as InvoiceAddresseeType,
    note: row.note,
    isActive: row.is_active,
  };
}

function mapMedicalCorporation(row: MedicalCorporationRow): MedicalCorporationEntity {
  return {
    id: row.id,
    corporationCode: row.corporation_code,
    corporationName: row.corporation_name,
    corporationNameKana: row.corporation_name_kana,
    postalCode: row.postal_code,
    address: row.address,
    tel: row.tel,
    note: row.note,
    isActive: row.is_active,
  };
}

function mapAssignment(row: AssignmentRow): CustomerBillingAssignmentEntity {
  return {
    id: row.id,
    customerId: row.customer_id,
    billingAccountId: row.billing_account_id,
    billingAccountName: row.billing_account_name ?? undefined,
    validFrom: row.valid_from,
    validTo: row.valid_to,
    isActive: row.is_active,
  };
}

const BILLING_COLUMNS = {
  billingCode: 'billing_code',
  billingName: 'billing_name',
  billingNameKana: 'billing_name_kana',
  contactName: 'contact_name',
  email: 'email',
  postalCode: 'postal_code',
  address: 'address',
  tel: 'tel',
  billingCycle: 'billing_cycle',
  closingDay: 'closing_day',
  paymentTerms: 'payment_terms',
  invoiceAddresseeType: 'invoice_addressee_type',
  note: 'note',
  isActive: 'is_active',
} as const;

const CORPORATION_COLUMNS = {
  corporationCode: 'corporation_code',
  corporationName: 'corporation_name',
  corporationNameKana: 'corporation_name_kana',
  postalCode: 'postal_code',
  address: 'address',
  tel: 'tel',
  note: 'note',
  isActive: 'is_active',
} as const;

export class PgBillingHierarchyRepository implements IBillingHierarchyRepository {
  constructor(private readonly db: Queryable) {}

  async listBillingAccounts(search?: string): Promise<BillingAccountEntity[]> {
    const values: unknown[] = [];
    let where = 'where is_active';
    if (search?.trim()) {
      values.push(`%${search.trim()}%`);
      where += ` and (billing_code ilike $1 or billing_name ilike $1 or billing_name_kana ilike $1)`;
    }
    const result = await this.db.query<BillingAccountRow>(
      `select * from billing_accounts ${where} order by billing_code asc`,
      values,
    );
    return result.rows.map(mapBillingAccount);
  }

  async findBillingAccountById(id: string): Promise<BillingAccountEntity | null> {
    const result = await this.db.query<BillingAccountRow>(
      `select * from billing_accounts where id = $1 and is_active`,
      [id],
    );
    const row = result.rows[0];
    return row ? mapBillingAccount(row) : null;
  }

  async findBillingAccountByCode(code: string): Promise<BillingAccountEntity | null> {
    const result = await this.db.query<BillingAccountRow>(
      `select * from billing_accounts where billing_code = $1 and is_active`,
      [code],
    );
    const row = result.rows[0];
    return row ? mapBillingAccount(row) : null;
  }

  async saveBillingAccount(account: BillingAccountEntity, actorId?: string): Promise<void> {
    await this.db.query(
      `insert into billing_accounts
         (id, billing_code, billing_name, billing_name_kana, contact_name, email, postal_code, address, tel,
          billing_cycle, closing_day, payment_terms, invoice_addressee_type, note, is_active,
          created_by, updated_by)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$16)`,
      [
        account.id, account.billingCode, account.billingName, account.billingNameKana,
        account.contactName, account.email, account.postalCode, account.address, account.tel, account.billingCycle,
        account.closingDay, account.paymentTerms, account.invoiceAddresseeType, account.note,
        account.isActive, actorId ?? null,
      ],
    );
  }

  async updateBillingAccount(
    id: string,
    input: UpdateBillingAccountInput,
    actorId?: string,
  ): Promise<void> {
    const { sets, values } = buildPartialUpdate(input, BILLING_COLUMNS, 2);
    if (sets.length === 0) return;
    const actorIndex = values.length + 2;
    await this.db.query(
      `update billing_accounts set ${sets.join(', ')}, updated_by = $${actorIndex} where id = $1`,
      [id, ...values, actorId ?? null],
    );
  }

  async getBillingAccountDetail(id: string): Promise<BillingAccountDetail | null> {
    const account = await this.findBillingAccountById(id);
    if (!account) return null;
    const result = await this.db.query<{
      customer_id: string;
      customer_code: string;
      clinic_name: string;
      medical_corporation_id: string | null;
      medical_corporation_name: string | null;
      valid_from: string;
      valid_to: string | null;
    }>(
      `select c.id as customer_id, c.customer_code, c.clinic_name, c.medical_corporation_id,
              mc.corporation_name as medical_corporation_name, a.valid_from, a.valid_to
       from customer_billing_assignments a
       join customers c on c.id = a.customer_id and c.is_active
       left join medical_corporations mc on mc.id = c.medical_corporation_id
       where a.billing_account_id = $1 and a.is_active
         and a.valid_from <= (now() at time zone 'Asia/Tokyo')::date
         and (a.valid_to is null or a.valid_to >= (now() at time zone 'Asia/Tokyo')::date)
       order by c.customer_code`,
      [id],
    );
    return {
      ...account,
      customers: result.rows.map((row) => ({
        customerId: row.customer_id,
        customerCode: row.customer_code,
        clinicName: row.clinic_name,
        medicalCorporationId: row.medical_corporation_id,
        medicalCorporationName: row.medical_corporation_name,
        validFrom: row.valid_from,
        validTo: row.valid_to,
      })),
    };
  }

  async listMedicalCorporations(search?: string): Promise<MedicalCorporationEntity[]> {
    const values: unknown[] = [];
    let where = 'where is_active';
    if (search?.trim()) {
      values.push(`%${search.trim()}%`);
      where += ` and (corporation_code ilike $1 or corporation_name ilike $1 or corporation_name_kana ilike $1)`;
    }
    const result = await this.db.query<MedicalCorporationRow>(
      `select * from medical_corporations ${where} order by corporation_code asc`,
      values,
    );
    return result.rows.map(mapMedicalCorporation);
  }

  async findMedicalCorporationById(id: string): Promise<MedicalCorporationEntity | null> {
    const result = await this.db.query<MedicalCorporationRow>(
      `select * from medical_corporations where id = $1 and is_active`,
      [id],
    );
    const row = result.rows[0];
    return row ? mapMedicalCorporation(row) : null;
  }

  async findMedicalCorporationByCode(code: string): Promise<MedicalCorporationEntity | null> {
    const result = await this.db.query<MedicalCorporationRow>(
      `select * from medical_corporations where corporation_code = $1 and is_active`,
      [code],
    );
    const row = result.rows[0];
    return row ? mapMedicalCorporation(row) : null;
  }

  async saveMedicalCorporation(
    corporation: MedicalCorporationEntity,
    actorId?: string,
  ): Promise<void> {
    await this.db.query(
      `insert into medical_corporations
         (id, corporation_code, corporation_name, corporation_name_kana, postal_code, address,
          tel, note, is_active, created_by, updated_by)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$10)`,
      [
        corporation.id, corporation.corporationCode, corporation.corporationName,
        corporation.corporationNameKana, corporation.postalCode, corporation.address,
        corporation.tel, corporation.note, corporation.isActive, actorId ?? null,
      ],
    );
  }

  async updateMedicalCorporation(
    id: string,
    input: UpdateMedicalCorporationInput,
    actorId?: string,
  ): Promise<void> {
    const { sets, values } = buildPartialUpdate(input, CORPORATION_COLUMNS, 2);
    if (sets.length === 0) return;
    const actorIndex = values.length + 2;
    await this.db.query(
      `update medical_corporations set ${sets.join(', ')}, updated_by = $${actorIndex} where id = $1`,
      [id, ...values, actorId ?? null],
    );
  }

  async findCurrentAssignmentByCustomer(
    customerId: string,
    date: string,
  ): Promise<CustomerBillingAssignmentEntity | null> {
    const result = await this.db.query<AssignmentRow>(
      `select a.*, ba.billing_name as billing_account_name
       from customer_billing_assignments a
       join billing_accounts ba on ba.id = a.billing_account_id and ba.is_active
       where a.customer_id = $1 and a.is_active
         and a.valid_from <= $2::date
         and (a.valid_to is null or a.valid_to >= $2::date)
       order by a.valid_from desc
       limit 1`,
      [customerId, date],
    );
    const row = result.rows[0];
    return row ? mapAssignment(row) : null;
  }

  async listAssignmentsByCustomer(
    customerId: string,
  ): Promise<CustomerBillingAssignmentEntity[]> {
    const result = await this.db.query<AssignmentRow>(
      `select a.*, ba.billing_name as billing_account_name
       from customer_billing_assignments a
       join billing_accounts ba on ba.id = a.billing_account_id
       where a.customer_id = $1
       order by a.valid_from desc, a.created_at desc`,
      [customerId],
    );
    return result.rows.map(mapAssignment);
  }

  async listAssignmentsByBillingAccount(
    billingAccountId: string,
    date: string,
  ): Promise<CustomerBillingAssignmentEntity[]> {
    const result = await this.db.query<AssignmentRow>(
      `select a.*, ba.billing_name as billing_account_name
       from customer_billing_assignments a
       join billing_accounts ba on ba.id = a.billing_account_id
       join customers c on c.id = a.customer_id and c.is_active
       where a.billing_account_id = $1 and a.is_active
         and a.valid_from <= $2::date
         and (a.valid_to is null or a.valid_to >= $2::date)
       order by a.valid_from desc`,
      [billingAccountId, date],
    );
    return result.rows.map(mapAssignment);
  }

  async replaceCustomerAssignment(
    customerId: string,
    billingAccountId: string,
    validFrom: string,
    validTo: string | null,
    actorId?: string,
  ): Promise<void> {
    await this.db.query(
      `update customer_billing_assignments
       set is_active = false, updated_by = $2
       where customer_id = $1 and is_active and valid_from >= $3::date`,
      [customerId, actorId ?? null, validFrom],
    );
    await this.db.query(
      `update customer_billing_assignments
       set valid_to = ($3::date - interval '1 day')::date, updated_by = $4
       where customer_id = $1 and is_active and valid_to is null
         and valid_from < $3::date
         and ($2::date is null or $2::date >= $3::date)`,
      [customerId, validTo, validFrom, actorId ?? null],
    );
    await this.db.query(
      `insert into customer_billing_assignments
         (id, customer_id, billing_account_id, valid_from, valid_to, is_active, created_by, updated_by)
       values (gen_random_uuid(), $1, $2, $3::date, $4::date, true, $5, $5)`,
      [customerId, billingAccountId, validFrom, validTo, actorId ?? null],
    );
  }

  async countActiveAssignmentsByBillingAccount(billingAccountId: string): Promise<number> {
    const result = await this.db.query<{ count: string }>(
      `select count(*) as count from customer_billing_assignments
       where billing_account_id = $1 and is_active
         and (valid_to is null or valid_to >= (now() at time zone 'Asia/Tokyo')::date)`,
      [billingAccountId],
    );
    return toNumber(result.rows[0]?.count);
  }

  async countIncompleteInvoicesByBillingAccount(billingAccountId: string): Promise<number> {
    const result = await this.db.query<{ count: string }>(
      `select count(*) as count from invoices
       where billing_account_id = $1 and is_active
         and status not in ('入金済')`,
      [billingAccountId],
    );
    return toNumber(result.rows[0]?.count);
  }
}
