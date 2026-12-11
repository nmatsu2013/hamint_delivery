import type { SalesOrderLineStatus, SalesOrderStatus } from './status.js';

export type PaymentStatusLabel = '未請求' | '請求済み' | '入金保留' | '入金済み';

export interface SalesOrderLineEntity {
  id: string;
  salesOrderId: string;
  productId: string;
  productCode?: string;
  productName?: string;
  modelNo?: string;
  specNote?: string | null;
  supplierId?: string;
  quantity: number;
  unitPrice: number;
  supplierUnitCost?: number | null;
  supplierCurrency?: string | null;
  listUnitPrice?: number | null;
  discountRate?: number | null;
  priceSource?: 'customer_price'|'discount_rate'|'product_new_price'|'standard'|'manual'|'adjustment'|null;
  orderLineType?: 'product' | 'shipping' | 'discount';
  currency: string;
  lineStatus: SalesOrderLineStatus;
  shippedQuantity: number;
  orderUnit: string | null; // order_unit（G）
  pieceQty: number | null; // piece_qty（H / AQ）
  productNote: string | null; // product_note（J）
  stockCheckStatus: string | null; // stock_check_status（K）
  isActive: boolean;
}

export interface SalesOrderEntity {
  id: string;
  orderNo: string;
  orderDate: string;
  customerId: string;
  customerName?: string;
  shipToId: string;
  shipToName?: string;
  requestedDate: string | null;
  status: SalesOrderStatus;
  totalAmount: number;
  currency: string;
  note: string | null;
  salesRep: string | null; // sales_rep（D）
  orderChannel: string | null; // order_channel（M）
  dealType: string | null; // deal_type（X）
  billingNote: string | null; // billing_note（I）
  isActive: boolean;
  lines: SalesOrderLineEntity[];
  paymentStatus?: PaymentStatusLabel;
  createdAt: string;
  updatedAt: string;
}

export interface SalesOrderSummaryEntity {
  id: string;
  orderNo: string;
  orderDate: string;
  customerId: string;
  customerName: string;
  shipToId: string;
  shipToName: string;
  requestedDate: string | null;
  status: SalesOrderStatus;
  totalAmount: number;
  currency: string;
  quantity: number;
  mainProductName: string;
  lineCount: number;
  paymentStatus: PaymentStatusLabel;
  salesRep: string | null;
  statusNotes: Array<{ notedOn: string; content: string }>;
}

export interface CreateSalesOrderLineInput {
  productId: string;
  quantity: number;
  orderUnit?: string | null;
  /** 省略時は quantity × 製品の入数（packQty） */
  pieceQty?: number | null;
  productNote?: string | null;
  /** 送料・値引き明細だけ、台帳の初期値を上書きできる。 */
  unitPrice?: number | null;
}

export interface CreateSalesOrderInput {
  customerId: string;
  shipToId: string;
  requestedDate?: string;
  note?: string;
  salesRep?: string | null;
  orderChannel?: string | null;
  dealType?: string | null;
  billingNote?: string | null;
  lines: CreateSalesOrderLineInput[];
}

export interface UpdateSalesOrderManagementLineInput {
  id: string; // 受注明細ID（この受注の明細であること）
  orderUnit?: string | null;
  pieceQty?: number | null;
  productNote?: string | null;
  stockCheckStatus?: string | null;
}

export interface UpdateSalesOrderManagementInput {
  salesRep?: string | null;
  orderChannel?: string | null;
  dealType?: string | null;
  billingNote?: string | null;
  lines?: UpdateSalesOrderManagementLineInput[];
}

export function calculateTotalAmount(
  lines: ReadonlyArray<{ quantity: number; unitPrice: number }>,
): number {
  return lines.reduce((total, line) => total + line.quantity * line.unitPrice, 0);
}
