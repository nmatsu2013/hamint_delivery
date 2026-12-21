import type {
  ImportApplicationEntity,
  ImportApplicationFeeEntity,
  ImportDocumentEntity,
  UpdateImportApplicationStatusInput,
} from '../domain/entities/import-application.entity.js';
import { normalizeImportApplicationStatus } from '../domain/entities/status-mapper.js';
import type {
  IImportApplicationRepository,
  ImportApplicationListParams,
} from '../domain/repositories/import-application.repository.interface.js';
import { toNullableNumber, toNumber, type Queryable } from './database.js';

interface ApplicationRow {
  id: string;
  application_no: string;
  purchase_order_id: string;
  po_no?: string;
  application_type: string;
  application_type_id: string | null;
  applied_date: string | null;
  status: string;
  confirmed_date: string | null;
  assignee_id: string | null;
  note: string | null;
  customs_broker: string | null;
  import_permit_date: string | null;
  carrier: string | null;
  cost_note: string | null;
  mhlw_application_no: string | null;
  carrier_submitted_date: string | null;
  carrier_booked_date: string | null;
  awb_no: string | null;
  mhlw_status: string | null;
  permit_returned_date: string | null;
  mhlw_note: string | null;
  customs_status: string | null;
  customs_note: string | null;
  taxable_value: string | null;
  duty_total: string | null;
  import_consumption_tax: string | null;
  customs_fee: string | null;
  other_costs: string | null;
  currency: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

interface DocumentRow {
  id: string;
  application_id: string;
  document_name: string;
  file_path: string | null;
  submitted_date: string | null;
  is_active: boolean;
}

interface FeeRow {
  id: string; application_id: string; fee_type_id: string; type_code: string; type_name: string;
  calculation_method: 'fixed'|'rate'|'actual'; amount: string; rate: string|null;
  currency: string; is_active: boolean;
}

function mapFee(row: FeeRow): ImportApplicationFeeEntity {
  const amount = toNumber(row.amount);
  const rate = toNullableNumber(row.rate);
  return {
    id: row.id, applicationId: row.application_id, feeTypeId: row.fee_type_id,
    feeTypeCode: row.type_code, feeTypeName: row.type_name,
    calculationMethod: row.calculation_method, amount, rate, currency: row.currency,
    calculatedAmount: row.calculation_method === 'rate' ? amount * (rate ?? 0) / 100 : amount,
    isActive: row.is_active,
  };
}

function mapDocument(row: DocumentRow): ImportDocumentEntity {
  return {
    id: row.id,
    applicationId: row.application_id,
    documentName: row.document_name,
    filePath: row.file_path,
    submittedDate: row.submitted_date,
    isActive: row.is_active,
  };
}

function mapApplication(
  row: ApplicationRow,
  documents: ImportDocumentEntity[],
  fees: ImportApplicationFeeEntity[],
): ImportApplicationEntity {
  return {
    id: row.id,
    applicationNo: row.application_no,
    purchaseOrderId: row.purchase_order_id,
    purchaseOrderNo: row.po_no,
    applicationType: row.application_type,
    applicationTypeId: row.application_type_id,
    appliedDate: row.applied_date,
    status: normalizeImportApplicationStatus(row.status),
    confirmedDate: row.confirmed_date,
    assigneeId: row.assignee_id,
    note: row.note,
    customsBroker: row.customs_broker,
    importPermitDate: row.import_permit_date,
    carrier: row.carrier,
    costNote: row.cost_note,
    mhlwApplicationNo: row.mhlw_application_no,
    carrierSubmittedDate: row.carrier_submitted_date,
    carrierBookedDate: row.carrier_booked_date,
    awbNo: row.awb_no,
    mhlwStatus: row.mhlw_status ?? '申請準備中',
    permitReturnedDate: row.permit_returned_date,
    mhlwNote: row.mhlw_note,
    customsStatus: row.customs_status ?? '未着手',
    customsNote: row.customs_note,
    taxableValue: toNullableNumber(row.taxable_value),
    dutyTotal: toNullableNumber(row.duty_total),
    importConsumptionTax: toNullableNumber(row.import_consumption_tax),
    customsFee: toNullableNumber(row.customs_fee),
    otherCosts: toNullableNumber(row.other_costs),
    currency: row.currency,
    isActive: row.is_active,
    documents,
    fees,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

const APPLICATION_SELECT = `
  select ia.*, po.po_no
  from import_applications ia
  join purchase_orders po on po.id = ia.purchase_order_id
`;

export class PgImportApplicationRepository implements IImportApplicationRepository {
  constructor(private readonly db: Queryable) {}

  private async findDocuments(applicationId: string): Promise<ImportDocumentEntity[]> {
    const result = await this.db.query<DocumentRow>(
      `select * from import_documents
       where application_id = $1 and is_active order by created_at, id`,
      [applicationId],
    );
    return result.rows.map(mapDocument);
  }

  private async findFees(applicationId: string): Promise<ImportApplicationFeeEntity[]> {
    const result = await this.db.query<FeeRow>(
      `select f.*, t.type_code, t.type_name, t.calculation_method
       from import_application_fees f join import_fee_types t on t.id=f.fee_type_id
       where f.application_id=$1 and f.is_active order by t.sort_order, f.created_at`,
      [applicationId],
    );
    return result.rows.map(mapFee);
  }

  async findById(id: string): Promise<ImportApplicationEntity | null> {
    const result = await this.db.query<ApplicationRow>(
      `${APPLICATION_SELECT} where ia.id = $1 and ia.is_active`,
      [id],
    );
    const row = result.rows[0];
    if (!row) {
      return null;
    }
    return mapApplication(row, await this.findDocuments(row.id), await this.findFees(row.id));
  }

  async findByPurchaseOrderId(purchaseOrderId: string): Promise<ImportApplicationEntity | null> {
    const result = await this.db.query<{ id: string }>(
      `select id from import_applications
       where purchase_order_id = $1 and is_active order by created_at asc limit 1`,
      [purchaseOrderId],
    );
    const id = result.rows[0]?.id;
    return id ? this.findById(id) : null;
  }

  async findByApplicationNo(applicationNo: string): Promise<ImportApplicationEntity | null> {
    const result = await this.db.query<{ id: string }>(
      `select id from import_applications where application_no = $1 and is_active`,
      [applicationNo],
    );
    const id = result.rows[0]?.id;
    return id ? this.findById(id) : null;
  }

  async generateApplicationNo(date: Date): Promise<string> {
    const ymd = date.toISOString().slice(2, 10).replace(/-/g, '');
    const prefix = `ia${ymd}-`;
    await this.db.query(`select pg_advisory_xact_lock(hashtext($1))`, [prefix]);
    const result = await this.db.query<{ next: string }>(
      `select coalesce(max(substring(application_no from '[0-9]+$')::int), 0) + 1 as next
       from import_applications where application_no like $1`,
      [`${prefix}%`],
    );
    return `${prefix}${String(toNumber(result.rows[0]?.next, 1)).padStart(2, '0')}`;
  }

  async save(application: ImportApplicationEntity): Promise<void> {
    await this.db.query(
      `insert into import_applications
        (id, application_no, purchase_order_id, application_type, applied_date, status,
         confirmed_date, assignee_id, note, customs_broker, import_permit_date, carrier, cost_note,
         mhlw_application_no, carrier_submitted_date, carrier_booked_date, awb_no, mhlw_status, permit_returned_date, mhlw_note, customs_status, customs_note,
         taxable_value, duty_total, import_consumption_tax, customs_fee, other_costs,
         currency, is_active)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27,$28,true)`,
      [
        application.id,
        application.applicationNo,
        application.purchaseOrderId,
        application.applicationType,
        application.appliedDate,
        application.status,
        application.confirmedDate,
        application.assigneeId,
        application.note,
        application.customsBroker,
        application.importPermitDate,
        application.carrier,
        application.costNote,
        application.mhlwApplicationNo,
        application.carrierSubmittedDate,
        application.carrierBookedDate,
        application.awbNo,
        application.mhlwStatus,
        application.permitReturnedDate,
        application.mhlwNote,
        application.customsStatus,
        application.customsNote,
        application.taxableValue,
        application.dutyTotal,
        application.importConsumptionTax,
        application.customsFee,
        application.otherCosts,
        application.currency,
      ],
    );
    for (const document of application.documents) {
      await this.db.query(
        `insert into import_documents
          (id, application_id, document_name, file_path, submitted_date, is_active)
         values ($1,$2,$3,$4,$5,true)`,
        [
          document.id,
          application.id,
          document.documentName,
          document.filePath,
          document.submittedDate,
        ],
      );
    }
  }

  async updateStatus(
    id: string,
    input: UpdateImportApplicationStatusInput,
    actorId?: string,
  ): Promise<void> {
    await this.db.query(
      `update import_applications set
         status = coalesce($2, status),
         confirmed_date = coalesce($3, confirmed_date),
         note = coalesce($4, note),
         customs_broker = coalesce($5, customs_broker),
         import_permit_date = coalesce($6, import_permit_date),
         carrier = coalesce($7, carrier),
         cost_note = coalesce($8, cost_note),
         mhlw_application_no = coalesce($9, mhlw_application_no),
         carrier_submitted_date = coalesce($10, carrier_submitted_date),
         taxable_value = coalesce($11, taxable_value),
         duty_total = coalesce($12, duty_total),
         import_consumption_tax = coalesce($13, import_consumption_tax),
         customs_fee = coalesce($14, customs_fee),
         other_costs = coalesce($15, other_costs),
         mhlw_status = coalesce($16, mhlw_status),
         permit_returned_date = coalesce($17, permit_returned_date),
         mhlw_note = coalesce($18, mhlw_note),
         customs_status = coalesce($19, customs_status),
         customs_note = coalesce($20, customs_note),
         applied_date = coalesce($21, applied_date),
         awb_no = coalesce($22, awb_no),
         carrier_booked_date = coalesce($23, carrier_booked_date),
         updated_by = $24
       where id = $1`,
      [
        id,
        input.status,
        input.confirmedDate ?? null,
        input.note ?? null,
        input.customsBroker ?? null,
        input.importPermitDate ?? null,
        input.carrier ?? null,
        input.costNote ?? null,
        input.mhlwApplicationNo ?? null,
        input.carrierSubmittedDate ?? null,
        input.taxableValue ?? null,
        input.dutyTotal ?? null,
        input.importConsumptionTax ?? null,
        input.customsFee ?? null,
        input.otherCosts ?? null,
        input.mhlwStatus ?? null,
        input.permitReturnedDate ?? null,
        input.mhlwNote ?? null,
        input.customsStatus ?? null,
        input.customsNote ?? null,
        input.appliedDate ?? null,
        input.awbNo ?? null,
        input.carrierBookedDate ?? null,
        actorId ?? null,
      ],
    );
  }

  async findApplicationType(id: string): Promise<{ id: string; typeName: string } | null> {
    const result = await this.db.query<{id:string;type_name:string}>(
      `select id,type_name from import_application_types where id=$1 and is_active`, [id],
    );
    const row=result.rows[0]; return row ? {id:row.id,typeName:row.type_name} : null;
  }

  async findApplicationTypeByCode(code: string): Promise<{ id: string; typeName: string } | null> {
    const result = await this.db.query<{id:string;type_name:string}>(
      `select id,type_name from import_application_types where type_code=$1 and is_active`, [code],
    );
    const row=result.rows[0]; return row ? {id:row.id,typeName:row.type_name} : null;
  }

  async findFeeTypes(ids: string[]): Promise<Array<{id:string;calculationMethod:'fixed'|'rate'|'actual'}>> {
    if (ids.length===0) return [];
    const result=await this.db.query<{id:string;calculation_method:'fixed'|'rate'|'actual'}>(
      `select id,calculation_method from import_fee_types where id=any($1::uuid[]) and is_active`, [ids],
    );
    return result.rows.map(row=>({id:row.id,calculationMethod:row.calculation_method}));
  }

  async updateTypeAndFees(
    id: string,
    applicationType: {id:string;typeName:string},
    fees: Array<Pick<ImportApplicationFeeEntity,'id'|'feeTypeId'|'amount'|'rate'|'currency'>>,
    actorId?: string,
  ): Promise<void> {
    await this.db.query(
      `update import_applications set application_type_id=$2, application_type=$3, updated_by=$4 where id=$1`,
      [id,applicationType.id,applicationType.typeName,actorId??null],
    );
    await this.db.query(
      `update import_application_fees set is_active=false,updated_by=$2
       where application_id=$1 and is_active`, [id,actorId??null],
    );
    for(const fee of fees){
      await this.db.query(
        `insert into import_application_fees
          (id,application_id,fee_type_id,amount,rate,currency,is_active,created_by,updated_by)
         values($1,$2,$3,$4,$5,$6,true,$7,$7)`,
        [fee.id,id,fee.feeTypeId,fee.amount,fee.rate,fee.currency,actorId??null],
      );
    }
  }

  async list(
    params: ImportApplicationListParams,
  ): Promise<{ items: ImportApplicationEntity[]; total: number }> {
    const values: unknown[] = [];
    const conditions: string[] = ['ia.is_active'];
    if (params.status) {
      values.push(params.status);
      conditions.push(`ia.status = $${values.length}`);
    }
    if (params.search?.trim()) {
      values.push(`%${params.search.trim()}%`);
      const index = values.length;
      conditions.push(`(
        ia.application_no ilike $${index}
        or po.po_no ilike $${index}
        or ia.awb_no ilike $${index}
        or ia.carrier ilike $${index}
        or ia.cost_note ilike $${index}
        or ia.note ilike $${index}
        or ia.customs_broker ilike $${index}
      )`);
    }
    values.push(params.limit, params.offset);
    const limitIndex = values.length - 1;
    const offsetIndex = values.length;

    const result = await this.db.query<ApplicationRow & { total_count: string }>(
      `select ia.*, po.po_no, count(*) over() as total_count
       from import_applications ia
       join purchase_orders po on po.id = ia.purchase_order_id
       where ${conditions.join(' and ')}
       order by ia.created_at desc
       limit $${limitIndex} offset $${offsetIndex}`,
      values,
    );

    const items: ImportApplicationEntity[] = [];
    for (const row of result.rows) {
      items.push(mapApplication(row, await this.findDocuments(row.id), await this.findFees(row.id)));
    }
    return { items, total: toNumber(result.rows[0]?.total_count) };
  }
}
