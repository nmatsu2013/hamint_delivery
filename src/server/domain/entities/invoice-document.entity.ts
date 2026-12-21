/** 請求書帳票の生成時点スナップショット。マスタ変更後も内容を変えない。 */
export interface InvoiceDocumentSnapshot {
  invoiceNo: string;
  invoiceDate: string;
  dueDate: string | null;
  addresseeName: string;
  addresseePostalCode: string | null;
  addresseeAddress: string | null;
  addresseeEmail: string | null;
  paymentTerms: string | null;
  billingMonth: string | null;
  orderNos: string[];
  lines: Array<{
    productName: string;
    quantity: number;
    unitPrice: number;
    amount: number;
    currency: string;
  }>;
  subtotal: number;
  shippingAndDiscount: number;
  tax: number;
  total: number;
  currency: string;
  note: string | null;
  issuerNote: string | null;
}

export interface InvoiceDocumentEntity {
  id: string;
  invoiceId: string;
  versionNo: number;
  snapshot: InvoiceDocumentSnapshot;
  generationNote?: string | null;
  generatedAt: string;
  generatedBy: string | null;
  isActive: boolean;
}

export interface InvoiceSendHistoryEntity {
  id: string;
  invoiceId: string;
  invoiceDocumentId: string | null;
  sentAt: string;
  sendMethod: string | null;
  destination: string | null;
  note: string | null;
  createdBy: string | null;
  createdAt: string;
}

export interface AddInvoiceSendHistoryInput {
  invoiceDocumentId?: string | null;
  sentAt?: string;
  sendMethod?: string | null;
  destination?: string | null;
  note?: string | null;
}
