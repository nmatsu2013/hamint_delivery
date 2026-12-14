import type {
  PurchaseOrderDocumentEntity,
  PurchaseOrderDocumentLineEntity,
  PurchaseOrderDocumentSummaryEntity,
} from '../entities/purchase-order-document.entity.js';

export interface PurchaseOrderDocumentListParams {
  search?: string;
  status?: '下書き' | '確定';
  limit: number;
  offset: number;
}

export interface IPurchaseOrderDocumentRepository {
  findById(id: string): Promise<PurchaseOrderDocumentEntity | null>;
  list(params: PurchaseOrderDocumentListParams): Promise<{ items: PurchaseOrderDocumentSummaryEntity[]; total: number }>;
  generateDocumentNo(date: Date): Promise<string>;
  save(document: PurchaseOrderDocumentEntity, lines: PurchaseOrderDocumentLineEntity[], actorId: string): Promise<void>;
  update(document: PurchaseOrderDocumentEntity, lines: PurchaseOrderDocumentLineEntity[], actorId: string): Promise<void>;
}
