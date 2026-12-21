import { z } from 'zod';

const dateString = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'YYYY-MM-DD形式で入力してください');

export const PaginationSchema = z.object({
  limit: z.coerce.number().int().positive().max(200).optional(),
  offset: z.coerce.number().int().min(0).optional(),
});

export const SalesOrderListQuerySchema = PaginationSchema.extend({
  customer: z.string().optional(),
  customerId: z.string().uuid().optional(),
  productId: z.string().uuid().optional(),
  requestedDate: dateString.optional(),
  status: z.string().optional(),
  orderDateFrom: dateString.optional(),
  orderDateTo: dateString.optional(),
  purchaseOrderDate: dateString.optional(),
  arrivalDate: dateString.optional(),
  receivedDate: dateString.optional(),
  search: z.string().optional(),
});

export const PurchaseOrderListQuerySchema = PaginationSchema.extend({
  status: z.string().optional(),
  customerId: z.string().uuid().optional(),
  orderDateFrom: dateString.optional(),
  orderDateTo: dateString.optional(),
});

export const ShipmentListQuerySchema = PaginationSchema.extend({
  direction: z.string().optional(),
});

export const DeliveryScheduleQuerySchema = z.object({
  customerId: z.string().uuid(),
  dateFrom: dateString,
  dateTo: dateString,
});

export const InvoiceListQuerySchema = PaginationSchema.extend({
  status: z.string().optional(),
  customerId: z.string().uuid().optional(),
  billingAccountId: z.string().uuid().optional(),
  orderDateFrom: dateString.optional(),
  orderDateTo: dateString.optional(),
  invoiceType: z.enum(['per_order', 'monthly']).optional(),
  billingMonth: z
    .string()
    .regex(/^\d{4}-\d{2}$/, 'YYYY-MM形式で入力してください')
    .optional(),
  /** 'true' のとき送付日が未設定（sent_date is null）の請求だけ */
  unsent: z.enum(['true', 'false']).optional(),
});

export const OptionListQuerySchema = z.object({
  listKey: z.string().optional(),
});

export const QuotationListQuerySchema = PaginationSchema.extend({
  customerId: z.string().uuid().optional(),
  search: z.string().optional(),
  status: z.enum(['未送付', '送付済', '受注済']).optional(),
});

export const OrderManagementQuerySchema = PaginationSchema.extend({
  search: z.string().optional(),
  salesRep: z.string().optional(),
  orderDateFrom: dateString.optional(),
  orderDateTo: dateString.optional(),
  alert: z.enum(['unpaid_overdue', 'undelivered', 'no_invoice_sent']).optional(),
});

export const ImportApplicationListQuerySchema = PaginationSchema.extend({
  status: z.string().optional(),
  search: z.string().optional(),
});

export const AvailableLotsQuerySchema = z.object({
  productId: z.string().uuid().optional(),
});

export const TraceQuerySchema = z.object({
  lotNo: z.string().min(1, 'ロット番号を指定してください'),
});

export const PriceResolveQuerySchema = z.object({
  customerId: z.string().uuid(),
  productId: z.string().uuid(),
  date: dateString.optional(),
});

export const ProductSearchQuerySchema = z.object({
  search: z.string().trim().min(1).max(100).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
});

export const OrderProductSearchQuerySchema = z.object({
  customerId: z.string().uuid(),
  productName: z.string().trim().max(100).optional(),
  date: dateString.optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  offset: z.coerce.number().int().min(0).optional(),
});

export const AuditLogQuerySchema = PaginationSchema.extend({
  tableName: z.string().optional(),
  recordId: z.string().uuid().optional(),
});

export type SalesOrderListQueryDto = z.infer<typeof SalesOrderListQuerySchema>;
export type PurchaseOrderListQueryDto = z.infer<typeof PurchaseOrderListQuerySchema>;
export type ShipmentListQueryDto = z.infer<typeof ShipmentListQuerySchema>;
export type InvoiceListQueryDto = z.infer<typeof InvoiceListQuerySchema>;
export type ImportApplicationListQueryDto = z.infer<typeof ImportApplicationListQuerySchema>;
export type PriceResolveQueryDto = z.infer<typeof PriceResolveQuerySchema>;
export type OptionListQueryDto = z.infer<typeof OptionListQuerySchema>;
export type AuditLogQueryDto = z.infer<typeof AuditLogQuerySchema>;
