import type {
  InvoiceDocumentEntity,
  InvoiceSendHistoryEntity,
} from '../entities/invoice-document.entity.js';

export interface IInvoiceDocumentRepository {
  nextDocumentVersion(invoiceId: string): Promise<number>;
  saveDocument(document: InvoiceDocumentEntity, actorId?: string): Promise<void>;
  findDocumentById(id: string): Promise<InvoiceDocumentEntity | null>;
  listDocuments(invoiceId: string): Promise<InvoiceDocumentEntity[]>;
  saveSendHistory(history: InvoiceSendHistoryEntity): Promise<void>;
  listSendHistory(invoiceId: string): Promise<InvoiceSendHistoryEntity[]>;
  findSendHistoryById(id: string): Promise<InvoiceSendHistoryEntity | null>;
}
