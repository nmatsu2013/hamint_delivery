export interface QuotationLineEntity {
  id: string;
  quotationId: string;
  lineNo: number;
  productId: string;
  productCode?: string;
  productName?: string;
  quantity: number;
  orderUnit: string | null;
  pieceQty: number | null;
  unitPrice: number | null;
  currency: string;
  lineNote: string | null;
}

export interface QuotationEntity {
  id: string;
  quotationNo: string;
  customerId: string;
  customerName?: string;
  salesRep: string | null;
  requestedDate: string | null;
  requestMethod: string | null;
  sentDate: string | null;
  orderedDate: string | null;
  salesOrderId: string | null;
  salesOrderNo?: string | null;
  note: string | null;
  isActive: boolean;
  lines: QuotationLineEntity[];
  createdAt: string;
  updatedAt: string;
}

export interface QuotationSummaryEntity {
  id: string;
  quotationNo: string;
  customerId: string;
  customerName: string;
  salesRep: string | null;
  requestedDate: string | null;
  requestMethod: string | null;
  sentDate: string | null;
  orderedDate: string | null;
  salesOrderId: string | null;
  salesOrderNo: string | null;
  status: '未送付' | '送付済' | '受注済';
  lineCount: number;
}

export interface CreateQuotationLineInput {
  productId: string;
  quantity: number;
  orderUnit?: string | null;
  pieceQty?: number | null;
  unitPrice?: number | null;
  lineNote?: string | null;
}

export interface CreateQuotationInput {
  quotationNo?: string;
  customerId: string;
  salesRep?: string | null;
  requestedDate?: string | null;
  requestMethod?: string | null;
  sentDate?: string | null;
  note?: string | null;
  lines: CreateQuotationLineInput[];
}

export interface UpdateQuotationInput {
  salesRep?: string | null;
  requestedDate?: string | null;
  requestMethod?: string | null;
  sentDate?: string | null;
  note?: string | null;
  lines?: CreateQuotationLineInput[];
}

export interface ConvertQuotationInput {
  shipToId: string;
  orderDate?: string;
  orderChannel?: string | null;
}
