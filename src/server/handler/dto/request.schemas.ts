import { z } from 'zod';

const dateString = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'YYYY-MM-DD形式で入力してください');

export const CreateSalesOrderSchema = z.object({
  customerId: z.string().uuid(),
  shipToId: z.string().uuid(),
  requestedDate: dateString.optional(),
  note: z.string().optional(),
  salesRep: z.string().nullable().optional(),
  orderChannel: z.string().trim().min(1, '受注方法を選んでください'),
  dealType: z.string().nullable().optional(),
  billingNote: z.string().nullable().optional(),
  lines: z
    .array(
      z.object({
        productId: z.string().uuid(),
        quantity: z.number().int().positive({ message: '数量は1以上の整数である必要があります' }),
        orderUnit: z.string().nullable().optional(),
        pieceQty: z.number().int().min(0, '本数は0以上の整数である必要があります').nullable().optional(),
        productNote: z.string().nullable().optional(),
      }),
    )
    .min(1, { message: '明細を1件以上入力してください' }),
});

export const UpdateSalesOrderManagementSchema = z.object({
  salesRep: z.string().nullable().optional(),
  orderChannel: z.string().nullable().optional(),
  dealType: z.string().nullable().optional(),
  billingNote: z.string().nullable().optional(),
  lines: z
    .array(
      z.object({
        id: z.string().uuid(),
        orderUnit: z.string().nullable().optional(),
        pieceQty: z.number().int().min(0, '本数は0以上の整数である必要があります').nullable().optional(),
        productNote: z.string().nullable().optional(),
        stockCheckStatus: z.string().nullable().optional(),
      }),
    )
    .optional(),
});

export const CreateOrderStatusNoteSchema = z.object({
  notedOn: dateString.optional(),
  content: z
    .string()
    .trim()
    .min(1, '内容を入力してください')
    .max(2000, '内容は2000文字以内で入力してください'),
  tag: z.string().nullable().optional(),
});

export const CreatePurchaseOrdersFromSoSchema = z.object({
  salesOrderLineIds: z.array(z.string().uuid()).min(1, '受注明細を1件以上指定してください'),
  promisedDate: dateString.optional(),
  note: z.string().optional(),
  prepaymentOverride: z.object({ reason:z.string().trim().min(1,'理由を入力してください') }).optional(),
});

export const UpdatePurchaseOrderManagementSchema = z.object({
  boxStatus: z.string().nullable().optional(),
  packingListStatus: z.string().nullable().optional(),
  payoneerSubmittedDate: dateString.nullable().optional(),
});

export const CreateInternationalShipmentSchema = z.object({
  purchaseOrderId: z.string().uuid(),
  carrier: z.string().min(1, '配送業者は必須です'),
  blAwbNo: z.string().min(1, 'AWB/BL番号は必須です'),
  shippedDate: dateString,
  transportMode: z.string().optional(),
  etd: dateString.optional(),
  eta: dateString.optional(),
});

export const CreateDomesticShipmentSchema = z.object({
  salesOrderId: z.string().uuid(),
  carrier: z.string().min(1, '配送業者は必須です'),
  trackingNo: z.string().min(1, '追跡番号は必須です'),
  shippedDate: dateString,
  fifoOverrideReason: z.string().optional(),
  lines: z
    .array(
      z.object({
        salesOrderLineId: z.string().uuid(),
        lotId: z.string().uuid(),
        quantity: z.number().int().positive({ message: '出荷数量は1以上です' }),
      }),
    )
    .min(1, '出荷明細を1件以上指定してください'),
});

export const CreateDirectShipmentSchema = z.object({
  purchaseOrderId: z.string().uuid(),
  salesOrderId: z.string().uuid(),
  carrier: z.string().min(1, '輸送業者は必須です'),
  blAwbNo: z.string().optional(),
  carrierBookedDate: dateString.optional(),
  etd: dateString.optional(),
  shippedDate: dateString.optional(),
  scheduledDeliveryDate: dateString.optional(),
  note: z.string().optional(),
});

const nullableDate = dateString.nullable().optional();
const nullableText = z.string().nullable().optional();

export const UpdateShipmentSchema = z.object({
  carrier: nullableText,
  blAwbNo: nullableText,
  carrierBookedDate: nullableDate,
  etd: nullableDate,
  shippedDate: nullableDate,
  scheduledDeliveryDate: nullableDate,
  note: nullableText,
});

export const MarkDeliveredSchema = z.object({
  deliveredDate: dateString,
});

export const InspectAndReceiveSchema = z.object({
  poLineId: z.string().uuid(),
  receivedDate: dateString,
  goodQty: z.number().int().min(0),
  defectQty: z.number().int().min(0),
  damagedQty: z.number().int().min(0),
  lotNo: z.string().optional(),
  expiryDate: dateString.optional(),
  manufacturedDate: dateString.optional(),
  claimStatus: z.string().optional(),
  claimNote: z.string().optional(),
});

export const CreateInvoiceSchema = z.object({
  salesOrderId: z.string().uuid(),
  invoiceDate: dateString.optional(),
  dueDate: dateString.optional(),
});

export const CreateMonthlyInvoiceSchema = z.object({
  customerId: z.string().uuid(),
  billingMonth: z.string().regex(/^\d{4}-\d{2}$/, 'YYYY-MM形式で入力してください'),
  invoiceDate: dateString.optional(),
});

export const UpdateInvoiceSendingSchema = z.object({
  sentDate: nullableDate,
  sendMethod: nullableText,
  documentUrl: z
    .string()
    .url('有効なURLを入力してください')
    .refine(
      (val) => val.startsWith('http://') || val.startsWith('https://'),
      'http または https の URL のみ指定できます',
    )
    .nullable()
    .optional(),
  paymentNotifiedDate: nullableDate,
  dueDate: nullableDate,
});

export const RecordPaymentSchema = z.object({
  paidAmount: z.number().positive({ message: '入金額は0より大きい必要があります' }),
  paidDate: dateString,
  method: z.string().optional(),
  fee: z.number().min(0).optional(),
});

export const UpdatePaymentStatusSchema = z.object({
  toStatus: z.enum(['unpaid','hold_info_required','hold_normal','paid']),
  changedOn: dateString.optional(),
  note: z.string().max(2000).optional(),
  correction: z.boolean().optional(),
});
export const CreateOptionSchema = z.object({
  listKey: z.enum(['mhlw_status','customs_status','note_tag']),
  value: z.string().trim().min(1),
  stateKind: z.enum(['progress','irregular']).optional(),
});
export const UpdateOptionSchema = z.object({
  value: z.string().trim().min(1).optional(),
  sortOrder: z.number().int().min(0).optional(),
  isActive: z.boolean().optional(),
});
export const CreateCustomerAliasSchema = z.object({
  alias:z.string().trim().min(1), aliasKind:z.enum(['ja','en','kana','variant','transfer']),
});
export const UpdateCustomerAliasSchema = z.object({
  alias:z.string().trim().min(1).optional(), aliasKind:z.enum(['ja','en','kana','variant','transfer']).optional(), isActive:z.boolean().optional(),
});

export const CreateImportApplicationSchema = z.object({
  purchaseOrderId: z.string().uuid(),
  applicationType: z.string().optional(),
  appliedDate: dateString.optional(),
  assigneeId: z.string().uuid().optional(),
  note: z.string().optional(),
  customsBroker: z.string().optional(),
  mhlwApplicationNo: z.string().optional(),
  carrierSubmittedDate: dateString.optional(),
  awbNo: z.string().trim().max(100).optional(),
  documents: z
    .array(
      z.object({
        documentName: z.string().min(1),
        filePath: z.string().optional(),
        submittedDate: dateString.optional(),
      }),
    )
    .optional(),
});

export const UpdateImportApplicationStatusSchema = z.object({
  status: z.string().min(1).optional(),
  mhlwStatus: z.string().min(1).optional(),
  appliedDate: dateString.optional(),
  permitReturnedDate: dateString.optional(),
  mhlwNote: z.string().optional(),
  customsStatus: z.string().min(1).optional(),
  customsNote: z.string().optional(),
  confirmedDate: dateString.optional(),
  note: z.string().optional(),
  customsBroker: z.string().optional(),
  importPermitDate: dateString.optional(),
  declarationNo: z.string().optional(),
  mhlwApplicationNo: z.string().optional(),
  carrierSubmittedDate: dateString.optional(),
  awbNo: z.string().trim().max(100).optional(),
  taxableValue: z.number().min(0).optional(),
  dutyTotal: z.number().min(0).optional(),
  importConsumptionTax: z.number().min(0).optional(),
  customsFee: z.number().min(0).optional(),
  otherCosts: z.number().min(0).optional(),
});

export type CreateSalesOrderDto = z.infer<typeof CreateSalesOrderSchema>;
export type CreatePurchaseOrdersFromSoDto = z.infer<typeof CreatePurchaseOrdersFromSoSchema>;
export type CreateInternationalShipmentDto = z.infer<typeof CreateInternationalShipmentSchema>;
export type CreateDomesticShipmentDto = z.infer<typeof CreateDomesticShipmentSchema>;
export type MarkDeliveredDto = z.infer<typeof MarkDeliveredSchema>;
export type InspectAndReceiveDto = z.infer<typeof InspectAndReceiveSchema>;
export type CreateInvoiceDto = z.infer<typeof CreateInvoiceSchema>;
export type RecordPaymentDto = z.infer<typeof RecordPaymentSchema>;
export type CreateImportApplicationDto = z.infer<typeof CreateImportApplicationSchema>;
export type UpdateImportApplicationStatusDto = z.infer<typeof UpdateImportApplicationStatusSchema>;

const QuotationLineSchema = z.object({
  productId: z.string().uuid(),
  quantity: z.number().int().positive({ message: '数量は1以上の整数である必要があります' }),
  orderUnit: nullableText,
  pieceQty: z.number().int().min(0, '本数は0以上の整数である必要があります').nullable().optional(),
  unitPrice: z.number().min(0, '単価は0以上である必要があります').nullable().optional(),
  lineNote: nullableText,
});

export const CreateQuotationSchema = z.object({
  quotationNo: z.string().optional(),
  customerId: z.string().uuid(),
  salesRep: nullableText,
  requestedDate: nullableDate,
  requestMethod: nullableText,
  sentDate: nullableDate,
  note: nullableText,
  lines: z.array(QuotationLineSchema).min(1, '明細を1件以上入力してください'),
});

export const UpdateQuotationSchema = z.object({
  salesRep: nullableText,
  requestedDate: nullableDate,
  requestMethod: nullableText,
  sentDate: nullableDate,
  note: nullableText,
  lines: z.array(QuotationLineSchema).min(1, '明細を1件以上入力してください').optional(),
});

export const ConvertQuotationSchema = z.object({
  shipToId: z.string().uuid(),
  orderDate: dateString.optional(),
  orderChannel: nullableText,
});
