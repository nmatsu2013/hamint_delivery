export type PurchaseOrderDocumentStatus = '下書き' | '確定';

export interface PurchaseOrderDocumentLineEntity {
  id: string;
  documentId: string;
  lineNo: number;
  productName: string;
  productCode: string | null;
  quantity: number;
  unitPrice: number;
  lineNote: string | null;
}

export interface PurchaseOrderDocumentEntity {
  id: string;
  documentNo: string;
  status: PurchaseOrderDocumentStatus;
  orderDate: string;
  shippingDate: string | null;
  reservationDate: string | null;
  currency: string;
  supplierName: string;
  supplierContact: string | null;
  supplierTel: string | null;
  recipientCompany: string | null;
  recipientName: string | null;
  recipientAddress: string | null;
  recipientTel: string | null;
  issuerName: string;
  issuerContact: string | null;
  issuerTel: string | null;
  introduction: string;
  note: string | null;
  totalAmount: number;
  lines: PurchaseOrderDocumentLineEntity[];
  createdAt: string;
  updatedAt: string;
}

export interface PurchaseOrderDocumentSummaryEntity {
  id: string;
  documentNo: string;
  status: PurchaseOrderDocumentStatus;
  orderDate: string;
  shippingDate: string | null;
  currency: string;
  supplierName: string;
  recipientCompany: string | null;
  lineCount: number;
  totalAmount: number;
  updatedAt: string;
}

export interface PurchaseOrderDocumentLineInput {
  productName: string;
  productCode?: string | null;
  quantity: number;
  unitPrice: number;
  lineNote?: string | null;
}

export interface SavePurchaseOrderDocumentInput {
  status: PurchaseOrderDocumentStatus;
  orderDate: string;
  shippingDate?: string | null;
  reservationDate?: string | null;
  currency: string;
  supplierName: string;
  supplierContact?: string | null;
  supplierTel?: string | null;
  recipientCompany?: string | null;
  recipientName?: string | null;
  recipientAddress?: string | null;
  recipientTel?: string | null;
  issuerName: string;
  issuerContact?: string | null;
  issuerTel?: string | null;
  introduction: string;
  note?: string | null;
  lines: PurchaseOrderDocumentLineInput[];
}
