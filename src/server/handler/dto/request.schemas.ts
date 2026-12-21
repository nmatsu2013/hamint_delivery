import { z } from 'zod';

const dateString = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'YYYY-MM-DD形式で入力してください');

export const CreateSalesOrderSchema = z.object({
  customerId: z.string().uuid(),
  shipToId: z.string().uuid(),
  customerRequestNote: z.string().trim().max(2000).optional(),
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
        unitPrice: z.number().finite().nullable().optional(),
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

export const SaveSalesOrderLineSchema = z.object({
  productId: z.string().uuid(),
  quantity: z.number().int().positive('数量は1以上の整数で入力してください'),
  orderUnit: z.string().nullable().optional(),
  pieceQty: z.number().int().min(0, '本数は0以上で入力してください').nullable().optional(),
  productNote: z.string().max(2000).nullable().optional(),
});

export const CancelSalesOrderLinesSchema = z.object({
  lineIds: z.array(z.string().uuid()).min(1, '取消対象を選択してください'),
  reason: z.string().trim().min(1, '取消理由を入力してください').max(2000),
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
  scheduledShipDate: dateString.optional(),
  note: z.string().optional(),
  prepaymentOverride: z.object({ reason:z.string().trim().min(1,'理由を入力してください') }).optional(),
});

export const UpdatePurchaseOrderManagementSchema = z.object({
  boxStatus: z.string().nullable().optional(),
  packingListStatus: z.string().nullable().optional(),
  payoneerSubmittedDate: dateString.nullable().optional(),
});

export const UpdatePurchaseOrderSchema = z.object({
  supplierId: z.string().uuid(),
  orderedDate: dateString,
  scheduledShipDate: dateString.nullable(),
  confirmedShipDate: dateString.nullable(),
  currency: z.string().regex(/^[A-Z]{3}$/, '通貨は3文字の英大文字で入力してください'),
  note: z.string().max(2000).nullable(),
  boxStatus: z.string().nullable(),
  packingListStatus: z.string().nullable(),
  payoneerSubmittedDate: dateString.nullable(),
  lines: z.array(z.object({
    id: z.string().uuid(),
    quantity: z.number().int().positive('数量は1以上で入力してください'),
    unitCost: z.number().min(0, '仕入単価は0以上で入力してください'),
  })).min(1, '発注明細は1件以上必要です'),
  newSalesOrderLineIds: z.array(z.string().uuid()).max(100).optional(),
});

export const CancelPurchaseOrderSchema = z.object({
  reason: z.string().trim().min(1, '取消理由を入力してください').max(2000),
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
  trackingNo: nullableText,
  carrierBookedDate: nullableDate,
  etd: nullableDate,
  shippedDate: nullableDate,
  scheduledDeliveryDate: nullableDate,
  note: nullableText,
});

export const MarkDeliveredSchema = z.object({
  deliveredDate: dateString,
});

export const CorrectDeliveredDateSchema = z.object({
  deliveredDate: dateString,
  reason: z.string().trim().min(1, '訂正理由を入力してください').max(2000),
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
  currency: z.enum(['JPY', 'USD', 'KRW']).optional(),
  applyAnnualQuantityDiscount: z.boolean().optional(),
});

export const PreviewInvoiceSchema = z.object({
  salesOrderId: z.string().uuid(),
  invoiceDate: dateString.optional(),
  currency: z.enum(['JPY', 'USD', 'KRW']),
  applyAnnualQuantityDiscount: z.boolean().optional(),
});

export const CreateMonthlyInvoiceSchema = z
  .object({
    customerId: z.string().uuid().optional(),
    billingAccountId: z.string().uuid().optional(),
    billingMonth: z.string().regex(/^\d{4}-\d{2}$/, 'YYYY-MM形式で入力してください'),
    invoiceDate: dateString.optional(),
    currency: z.enum(['JPY', 'USD', 'KRW']).optional(),
    applyAnnualQuantityDiscount: z.boolean().optional(),
  })
  .refine((value) => Boolean(value.billingAccountId || value.customerId), {
    message: '顧客IDまたは請求先IDを指定してください',
  });

export const CreateInvoiceDocumentSchema = z.object({
  note: nullableText,
});

export const AddInvoiceSendHistorySchema = z.object({
  invoiceDocumentId: z.string().uuid().nullable().optional(),
  sentAt: z.string().min(1).optional(),
  sendMethod: nullableText,
  destination: nullableText,
  note: nullableText,
});

export const UpdateInvoiceSendingSchema = z.object({
  amount: z.number().positive('請求額は0より大きい金額を入力してください').optional(),
  changeReason: z.string().trim().min(1).max(2000).optional(),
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
  paymentAlertDate: nullableDate,
  dueDate: nullableDate,
});

export const RecordPaymentSchema = z.object({
  paidAmount: z.number().positive({ message: '入金額は0より大きい必要があります' }),
  paidDate: dateString,
  method: z.string().optional(),
  fee: z.number().min(0).optional(),
});

export const UpdatePaymentSchema = RecordPaymentSchema.extend({
  reason: z.string().trim().min(1, '訂正理由を入力してください').max(2000),
});

export const CancelPaymentSchema = z.object({
  reason: z.string().trim().min(1, '取消理由を入力してください').max(2000),
});

export const UpdatePaymentStatusSchema = z.object({
  toStatus: z.enum(['unpaid','notified','hold_info_required','hold_normal','paid','cancelled']),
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

export const CreateCustomerAddressSchema = z.object({
  shipToName: z.string().trim().min(1, '配送先名を入力してください').max(200),
  postalCode: z.string().trim().min(1, '郵便番号を入力してください').max(20),
  address: z.string().trim().min(1, '住所を入力してください').max(500),
  recipient: z.string().trim().max(200).nullable().optional().default(null),
  tel: z.string().trim().min(1, '電話番号を入力してください').max(50),
  deliveryNote: z.string().trim().max(1000).nullable().optional().default(null),
  isDefault: z.boolean().optional().default(false),
});

export const CreateCustomerSchema = z.object({
  customerCode: z.string().trim().min(1, '顧客コードを入力してください').max(50),
  clinicName: z.string().trim().min(1, 'クリニック名を入力してください').max(200),
  clinicNameKana: z.string().trim().max(200).nullable().optional().default(null),
  postalCode: z.string().trim().min(1, '郵便番号を入力してください').max(20),
  address: z.string().trim().min(1, 'クリニック住所を入力してください').max(500),
  tel: z.string().trim().max(50).nullable().optional().default(null),
  fax: z.string().trim().max(50).nullable().optional().default(null),
  email: z.string().trim().email('メール形式が不正です').max(200).nullable().optional().default(null),
  billingCycle: z.enum(['per_order', 'monthly']).default('per_order'),
  closingDay: z.number().int().min(1).max(31).nullable().optional().default(null),
  paymentTerms: z.string().trim().max(200).nullable().optional().default(null),
  licenseInfo: z.string().trim().max(2000).nullable().optional().default(null),
  note: z.string().trim().max(2000).nullable().optional().default(null),
  effectiveFrom: dateString,
  effectiveTo: dateString.nullable().optional().default(null),
  defaultAddress: CreateCustomerAddressSchema,
  medicalCorporationId: z.string().uuid().nullable().optional().default(null),
  billingAccountId: z.string().uuid().nullable().optional().default(null),
  billingAccountValidFrom: dateString.nullable().optional().default(null),
  representativeDoctorId: z.string().uuid().nullable().optional().default(null),
});

export const UpdateCustomerSchema = z.object({
  customerCode: z.string().trim().min(1).max(50).optional(),
  clinicName: z.string().trim().min(1).max(200).optional(),
  clinicNameKana: z.string().trim().max(200).nullable().optional(),
  postalCode: z.string().trim().min(1).max(20).optional(),
  address: z.string().trim().min(1).max(500).optional(),
  tel: z.string().trim().max(50).nullable().optional(),
  fax: z.string().trim().max(50).nullable().optional(),
  email: z.string().trim().email('メール形式が不正です').max(200).nullable().optional(),
  billingCycle: z.enum(['per_order', 'monthly']).optional(),
  closingDay: z.number().int().min(1).max(31).nullable().optional(),
  paymentTerms: z.string().trim().max(200).nullable().optional(),
  licenseInfo: z.string().trim().max(2000).nullable().optional(),
  note: z.string().trim().max(2000).nullable().optional(),
  effectiveFrom: dateString.optional(),
  effectiveTo: dateString.nullable().optional(),
  expectedUpdatedAt: z.string().optional(),
  medicalCorporationId: z.string().uuid().nullable().optional(),
  representativeDoctorId: z.string().uuid().nullable().optional(),
});

export const CustomerBillingAssignmentSchema = z.object({
  billingAccountId: z.string().uuid(),
  validFrom: dateString.optional(),
  validTo: dateString.nullable().optional().default(null),
});

export const CreateBillingAccountSchema = z.object({
  billingCode: z.string().trim().min(1, '請求先コードを入力してください').max(50),
  billingName: z.string().trim().min(1, '請求先名を入力してください').max(200),
  billingNameKana: z.string().trim().max(200).nullable().optional().default(null),
  contactName: z.string().trim().max(200).nullable().optional().default(null),
  email: z.string().trim().email('メール形式が不正です').max(200).nullable().optional().default(null),
  postalCode: z.string().trim().max(20).nullable().optional().default(null),
  address: z.string().trim().max(500).nullable().optional().default(null),
  tel: z.string().trim().max(50).nullable().optional().default(null),
  billingCycle: z.enum(['per_order', 'monthly']).default('per_order'),
  closingDay: z.number().int().min(1).max(31).nullable().optional().default(null),
  paymentTerms: z.string().trim().max(200).nullable().optional().default(null),
  invoiceAddresseeType: z.enum(['billing_name', 'corporation', 'clinic']).default('billing_name'),
  note: z.string().trim().max(2000).nullable().optional().default(null),
});

export const UpdateBillingAccountSchema = CreateBillingAccountSchema.partial().extend({
  isActive: z.boolean().optional(),
});

export const CreateMedicalCorporationSchema = z.object({
  corporationCode: z.string().trim().min(1, '医療法人コードを入力してください').max(50),
  corporationName: z.string().trim().min(1, '医療法人名を入力してください').max(200),
  corporationNameKana: z.string().trim().max(200).nullable().optional().default(null),
  postalCode: z.string().trim().max(20).nullable().optional().default(null),
  address: z.string().trim().max(500).nullable().optional().default(null),
  tel: z.string().trim().max(50).nullable().optional().default(null),
  note: z.string().trim().max(2000).nullable().optional().default(null),
});

export const UpdateMedicalCorporationSchema = CreateMedicalCorporationSchema.partial().extend({
  isActive: z.boolean().optional(),
});

export const CustomerHistorySchema = z.object({
  clinicName: z.string().trim().min(1).max(200).optional(),
  postalCode: z.string().trim().min(1).max(20).optional(),
  address: z.string().trim().min(1).max(500).optional(),
  tel: z.string().trim().max(50).nullable().optional(),
  validFrom: dateString,
  validTo: dateString.nullable().optional().default(null),
  expectedUpdatedAt: z.string().optional(),
});

export const UpdateDoctorSchema = z.object({
  displayName: z.string().trim().min(1).max(100).optional(),
  displayNameKana: z.string().trim().max(200).nullable().optional(),
  department: z.string().trim().max(100).nullable().optional(),
  email: z.string().trim().email('メール形式が不正です').max(200).nullable().optional(),
  tel: z.string().trim().max(50).nullable().optional(),
  address: z.string().trim().max(500).nullable().optional(),
  profile: z.string().trim().max(4000).nullable().optional(),
  affiliations: z.string().trim().max(1000).nullable().optional(),
  qualifications: z.string().trim().max(1000).nullable().optional(),
  specialty: z.string().trim().max(1000).nullable().optional(),
  treatmentStyle: z.string().trim().max(1000).nullable().optional(),
  message: z.string().trim().max(4000).nullable().optional(),
  employeeIdentifier: z.string().trim().max(200).nullable().optional(),
  employeeNumber: z.string().trim().max(200).nullable().optional(),
  medicalLicenseNo: z.string().trim().max(100).nullable().optional(),
  status: z.string().trim().min(1).max(30).optional(),
  effectiveFrom: dateString.optional(),
  effectiveTo: dateString.nullable().optional(),
  expectedUpdatedAt: z.string().optional(),
});

export const DoctorHistorySchema = z.object({
  displayName: z.string().trim().min(1).max(100).optional(),
  address: z.string().trim().max(500).nullable().optional(),
  tel: z.string().trim().max(50).nullable().optional(),
  validFrom: dateString,
  validTo: dateString.nullable().optional().default(null),
  expectedUpdatedAt: z.string().optional(),
});

export const CreateImportApplicationSchema = z.object({
  purchaseOrderId: z.string().uuid(),
  applicationType: z.string().optional(),
  appliedDate: dateString.optional(),
  assigneeId: z.string().uuid().optional(),
  note: z.string().optional(),
  customsBroker: z.string().optional(),
  carrier: z.string().trim().max(100).nullable().optional(),
  costNote: z.string().trim().max(2000).nullable().optional(),
  mhlwApplicationNo: z.string().optional(),
  carrierSubmittedDate: dateString.optional(),
  carrierBookedDate: dateString.optional(),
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
  carrier: z.string().trim().max(100).nullable().optional(),
  costNote: z.string().trim().max(2000).nullable().optional(),
  mhlwApplicationNo: z.string().optional(),
  carrierSubmittedDate: dateString.optional(),
  carrierBookedDate: dateString.optional(),
  awbNo: z.string().trim().max(100).optional(),
  taxableValue: z.number().min(0).optional(),
  dutyTotal: z.number().min(0).optional(),
  importConsumptionTax: z.number().min(0).optional(),
  customsFee: z.number().min(0).optional(),
  otherCosts: z.number().min(0).optional(),
  applicationTypeId: z.string().uuid().optional(),
  fees: z.array(z.object({
    feeTypeId: z.string().uuid(),
    amount: z.number().min(0),
    rate: z.number().min(0).nullable().optional(),
    currency: z.string().regex(/^[A-Z]{3}$/),
  })).optional(),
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
