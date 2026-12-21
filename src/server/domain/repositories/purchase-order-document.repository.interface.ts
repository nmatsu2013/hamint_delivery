import type {
  PurchaseOrderDocumentEntity,
  PurchaseOrderDocumentLineEntity,
  PurchaseOrderDocumentSourceEntity,
  PurchaseOrderDocumentSummaryEntity,
} from '../entities/purchase-order-document.entity.js';

export interface PurchaseOrderDocumentListParams {
  search?: string;
  status?: '下書き' | '確定';
  customerId?: string;
  limit: number;
  offset: number;
}

export interface IPurchaseOrderDocumentRepository {
  findById(id: string): Promise<PurchaseOrderDocumentEntity | null>;
  findSourceByPurchaseOrderNo(poNo: string): Promise<PurchaseOrderDocumentSourceEntity | null>;
  list(params: PurchaseOrderDocumentListParams): Promise<{ items: PurchaseOrderDocumentSummaryEntity[]; total: number }>;
  generateDocumentNo(date: Date): Promise<string>;
  save(document: PurchaseOrderDocumentEntity, lines: PurchaseOrderDocumentLineEntity[], actorId: string): Promise<void>;
  update(document: PurchaseOrderDocumentEntity, lines: PurchaseOrderDocumentLineEntity[], actorId: string): Promise<void>;
  setStatus(id: string, status: '下書き' | '確定', actorId: string): Promise<void>;
}
