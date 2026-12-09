import type {
  QuotationEntity,
  QuotationLineEntity,
  QuotationSummaryEntity,
} from '../entities/quotation.entity.js';

export type QuotationStatusFilter = '未送付' | '送付済' | '受注済';

export interface QuotationListParams {
  customerId?: string;
  search?: string;
  status?: QuotationStatusFilter;
  limit: number;
  offset: number;
}

export interface QuotationUpdateData {
  salesRep?: string | null;
  requestedDate?: string | null;
  requestMethod?: string | null;
  sentDate?: string | null;
  note?: string | null;
}

export interface IQuotationRepository {
  findById(id: string): Promise<QuotationEntity | null>;
  findByQuotationNo(quotationNo: string): Promise<QuotationEntity | null>;
  list(params: QuotationListParams): Promise<{ items: QuotationSummaryEntity[]; total: number }>;
  save(quotation: QuotationEntity, lines: QuotationLineEntity[]): Promise<void>;
  update(id: string, partial: QuotationUpdateData, actorId?: string): Promise<void>;
  replaceLines(id: string, lines: QuotationLineEntity[], actorId?: string): Promise<void>;
  linkSalesOrder(
    id: string,
    salesOrderId: string,
    orderedDate: string,
    actorId?: string,
  ): Promise<void>;
  generateQuotationNo(date: Date): Promise<string>;
}
