export interface Actor {
  id?: string;
  userId: string;
  name?: string;
  role: 'admin'|'office'|'sales';
}

export interface ListResponse<T> {
  items: T[];
  total: number;
  limit?: number;
  offset?: number;
}

export interface DashboardKpis {
  todayOrdersCount: number;
  pendingOrdersCount: number;
  inTransitOrdersCount: number;
  unpaidInvoicesCount: number;
  currentMonthOrdersCount: number;
  totalOrdersCount: number;
  statusCounts: Record<string, number>;
  businessDate: string;
}

export interface SalesOrderLine {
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
  priceSource?: 'customer_price' | 'discount_rate' | 'product_new_price' | 'standard' | 'manual' | 'adjustment' | null;
  orderLineType?: 'product' | 'shipping' | 'discount';
  orderUnit: string | null;
  pieceQty: number | null;
  productNote: string | null;
  stockCheckStatus: string | null;
  currency: string;
  lineStatus: string;
  shippedQuantity: number;
  isActive: boolean;
}

export interface SalesOrderSummary {
  id: string;
  orderNo: string;
  receptionNo?: number;
  orderDate: string;
  customerId: string;
  customerName: string;
  shipToId: string;
  shipToName: string;
  requestedDate: string | null;
  scheduledShipDate?: string | null;
  confirmedShipDate?: string | null;
  salesRep: string | null;
  status: string;
  totalAmount: number;
  currency: string;
  quantity: number;
  mainProductName: string;
  lineCount: number;
  paymentStatus: string;
  statusNotes: Array<{ notedOn: string; content: string }>;
  productLines: Array<{
    id: string;
    productName: string;
    productCode: string;
    quantity: number;
    orderUnit: string | null;
    pieceQty: number | null;
    lineStatus: string;
  }>;
}

export interface SalesOrder {
  id: string;
  orderNo: string;
  receptionNo?: number;
  orderDate: string;
  customerId: string;
  customerName?: string;
  shipToId: string;
  shipToName?: string;
  requestedDate: string | null;
  status: string;
  totalAmount: number;
  currency: string;
  note: string | null;
  salesRep: string | null;
  orderChannel: string | null;
  dealType: string | null;
  billingNote: string | null;
  isActive: boolean;
  lines: SalesOrderLine[];
  paymentStatus?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PurchaseOrderLine {
  id: string;
  purchaseOrderId: string;
  productId: string;
  productCode?: string;
  productName?: string;
  modelNo?: string;
  quantity: number;
  unitCost?: number;
  currency: string;
  salesOrderLineId: string | null;
  appliedHsCode: string | null;
  dutyRate?: number | null;
  dutyAmount?: number | null;
  dutyCurrency: string;
  receivedDate: string | null;
  inspectorId: string | null;
  goodQty: number | null;
  defectQty: number | null;
  damagedQty: number | null;
  claimStatus: string | null;
  claimNote: string | null;
  isActive: boolean;
}

export interface PurchaseOrder {
  id: string;
  poNo: string;
  supplierId: string;
  supplierName?: string;
  orderedDate: string;
  promisedDate: string | null;
  scheduledShipDate: string | null;
  confirmedShipDate: string | null;
  cancelReason?: string | null;
  currency: string;
  totalAmount: number;
  status: string;
  note: string | null;
  boxStatus: string | null;
  packingListStatus: string | null;
  payoneerSubmittedDate: string | null;
  isActive: boolean;
  lines: PurchaseOrderLine[];
  createdAt: string;
  updatedAt: string;
}

export interface PurchaseOrderSummary {
  id: string;
  poNo: string;
  salesOrderNo: string | null;
  supplierName: string;
  orderedDate: string;
  promisedDate: string | null;
  scheduledShipDate?: string | null;
  confirmedShipDate?: string | null;
  currency: string;
  totalAmount: number;
  status: string;
  boxStatus: string | null;
  packingListStatus: string | null;
  payoneerSubmittedDate: string | null;
  lineCount: number;
  totalQuantity: number;
}

export interface PurchaseOrderDocumentLine {
  id: string;
  documentId: string;
  lineNo: number;
  productName: string;
  productCode: string | null;
  quantity: number;
  unitPrice: number;
  lineNote: string | null;
}

export interface PurchaseOrderDocumentSummary {
  id: string;
  documentNo: string;
  status: '下書き' | '確定';
  orderDate: string;
  shippingDate: string | null;
  currency: string;
  supplierName: string;
  recipientCompany: string | null;
  lineCount: number;
  totalAmount: number;
  updatedAt: string;
}

export interface PurchaseOrderDocument {
  id: string;
  documentNo: string;
  sourcePurchaseOrderId: string | null;
  sourcePurchaseOrderNo: string | null;
  salesOrderId: string | null;
  salesOrderNo: string | null;
  status: '下書き' | '確定';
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
  lines: PurchaseOrderDocumentLine[];
  createdAt: string;
  updatedAt: string;
}

export interface PurchaseOrderDocumentPayload {
  status: '下書き' | '確定';
  sourcePurchaseOrderNo?: string | null;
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
  lines: Array<{
    productName: string;
    productCode: string | null;
    quantity: number;
    unitPrice: number;
    lineNote: string | null;
  }>;
}

export interface PurchaseOrderDocumentSource {
  sourcePurchaseOrderId: string;
  sourcePurchaseOrderNo: string;
  salesOrderId: string;
  salesOrderNo: string;
  recipientCompany: string;
  recipientName: string | null;
  recipientAddress: string;
  recipientTel: string;
}

export interface ImportDocument {
  id: string;
  applicationId: string;
  documentName: string;
  filePath: string | null;
  submittedDate: string | null;
  isActive: boolean;
}

export interface ImportApplication {
  id: string;
  applicationNo: string;
  purchaseOrderId: string;
  purchaseOrderNo?: string;
  applicationType: string;
  applicationTypeId: string | null;
  appliedDate: string | null;
  status: string;
  confirmedDate: string | null;
  assigneeId: string | null;
  note: string | null;
  customsBroker: string | null;
  importPermitDate: string | null;
  carrier: string | null;
  costNote: string | null;
  mhlwApplicationNo: string | null;
  carrierSubmittedDate: string | null;
  carrierBookedDate: string | null;
  awbNo: string | null;
  mhlwStatus: string;
  customsStatus: string;
  taxableValue?: number | null;
  dutyTotal?: number | null;
  importConsumptionTax?: number | null;
  customsFee?: number | null;
  otherCosts?: number | null;
  currency: string;
  isActive: boolean;
  documents: ImportDocument[];
  fees: Array<{
    id: string;
    applicationId: string;
    feeTypeId: string;
    feeTypeCode: string;
    feeTypeName: string;
    calculationMethod: 'fixed'|'rate'|'actual';
    amount: number;
    rate: number | null;
    currency: string;
    calculatedAmount: number;
    isActive: boolean;
  }>;
  createdAt: string;
  updatedAt: string;
}

export interface ShipmentLine {
  id: string;
  shipmentId: string;
  salesOrderLineId: string | null;
  purchaseOrderLineId: string | null;
  lotId: string | null;
  quantity: number;
  lotNo?: string;
  productName?: string;
  isActive: boolean;
}

export interface Shipment {
  id: string;
  shipmentNo: string;
  direction: 'domestic' | 'international' | 'direct';
  salesOrderId: string | null;
  shipToId: string | null;
  purchaseOrderId: string | null;
  shippedDate: string | null;
  carrier: string | null;
  trackingNo: string | null;
  deliveredDate: string | null;
  status: string;
  transportMode: string | null;
  blAwbNo: string | null;
  etd: string | null;
  eta: string | null;
  carrierBookedDate: string | null;
  scheduledDeliveryDate: string | null;
  note: string | null;
  isActive: boolean;
  lines: ShipmentLine[];
  createdAt: string;
  updatedAt: string;
}

export interface ShipmentSummary {
  id: string;
  shipmentNo: string;
  direction: 'domestic' | 'international' | 'direct';
  directionLabel: string;
  status: string;
  shippedDate: string | null;
  deliveredDate: string | null;
  carrier: string | null;
  trackingNo: string | null;
  orderNo?: string;
  poNo?: string;
  totalQuantity: number;
}

export interface DeliverySchedule {
  id: string;
  customerId: string;
  customerName: string;
  productId: string;
  productCode: string;
  productName: string;
  scheduledDate: string;
  startTime: string;
  endTime: string;
  deliveryWindow: 'am' | 'pm';
  status: 'scheduled' | 'delivering' | 'delivered' | 'cancelled';
  assigneeName: string | null;
  quantity: number;
  note: string | null;
}

export interface Payment {
  id: string;
  invoiceId: string;
  paidDate: string;
  paidAmount: number;
  currency: string;
  method: string | null;
  fee: number | null;
  isActive: boolean;
}

export interface InvoiceLine {
  id: string;
  invoiceId: string;
  salesOrderLineId: string | null;
  shipmentLineId: string | null;
  amount: number;
  currency: string;
  sourceAmount?: number;
  sourceCurrency?: string;
  exchangeRate?: number;
  productName?: string;
  quantity?: number;
  isActive: boolean;
}

export interface Invoice {
  id: string;
  invoiceNo: string;
  customerId: string;
  customerName?: string;
  billingAccountId?: string | null;
  billingAccountName?: string | null;
  invoiceAddresseeName?: string | null;
  invoiceAddresseeAddress?: string | null;
  invoiceAddresseeEmail?: string | null;
  invoiceAddresseePostalCode?: string | null;
  invoiceAddresseePaymentTerms?: string | null;
  invoiceDate: string;
  dueDate: string | null;
  invoiceType: 'per_order' | 'monthly';
  billingMonth: string | null;
  closingDate: string | null;
  sentDate: string | null;
  sendMethod: string | null;
  paymentNotifiedDate: string | null;
  documentUrl: string | null;
  paymentAlertDate: string | null;
  amount: number;
  currency: string;
  status: string;
  paymentStatus: 'unpaid' | 'notified' | 'hold_info_required' | 'hold_normal' | 'paid' | 'cancelled';
  paymentStatusLabel: string;
  isActive: boolean;
  lines: InvoiceLine[];
  payments: Payment[];
  paidAmount: number;
  unpaidAmount: number;
  salesOrderIds: string[];
  createdAt: string;
  updatedAt: string;
}

export interface InvoiceSummary {
  id: string;
  invoiceNo: string;
  customerName: string;
  billingAccountId?: string | null;
  billingAccountName?: string | null;
  invoiceDate: string;
  dueDate: string | null;
  invoiceType: 'per_order' | 'monthly';
  billingMonth: string | null;
  sentDate: string | null;
  sendMethod: string | null;
  paymentNotifiedDate: string | null;
  paymentAlertDate: string | null;
  documentUrl: string | null;
  amount: number;
  currency: string;
  status: string;
  paymentStatus: 'unpaid' | 'notified' | 'hold_info_required' | 'hold_normal' | 'paid' | 'cancelled';
  paymentStatusLabel: string;
  paidAmount: number;
  unpaidAmount: number;
  orderNos: string[];
}

export interface InvoiceAmountHistory {
  id: string;
  invoiceId: string;
  previousAmount: number;
  newAmount: number;
  currency: string;
  note: string | null;
  changedAt: string;
  changedBy: string | null;
}

export interface OrderStatusNote {
  id: string;
  salesOrderId: string;
  notedOn: string;
  content: string;
  createdBy: string | null;
  createdAt: string;
}

export interface ProgressStep {
  key: string;
  label: string;
  completed: boolean;
  completedAt: string | null;
  skipped?: boolean;
}

export interface SalesOrderDetail {
  order: SalesOrder;
  purchaseOrders: PurchaseOrder[];
  importApplications: ImportApplication[];
  shipments: Shipment[];
  invoices: Invoice[];
  notes: OrderStatusNote[];
  progress: ProgressStep[];
}

export interface AuditLog {
  id: string;
  tableName: string;
  recordId: string;
  action: 'INSERT' | 'UPDATE' | 'DELETE';
  userId: string | null;
  oldData: Record<string, unknown> | null;
  newData: Record<string, unknown> | null;
  createdAt: string;
}

export interface Customer {
  id: string;
  customerCode: string;
  clinicName: string;
  clinicNameKana: string | null;
  postalCode: string;
  address: string;
  tel: string | null;
  fax: string | null;
  email: string | null;
  closingDay: number | null;
  paymentTerms: string | null;
  licenseInfo: string | null;
  note: string | null;
  customerSymbol: string | null;
  region: string | null;
  transferName: string | null;
  billingCycle: 'per_order' | 'monthly';
  medicalCorporationId?: string | null;
  medicalCorporationName?: string | null;
  representativeDoctorId?: string | null;
  billingAccountId?: string | null;
  billingAccountName?: string | null;
  isActive: boolean;
}

export interface BillingAccount {
  id: string;
  billingCode: string;
  billingName: string;
  billingNameKana: string | null;
  contactName: string | null;
  email: string | null;
  postalCode: string | null;
  address: string | null;
  tel: string | null;
  billingCycle: 'per_order' | 'monthly';
  closingDay: number | null;
  paymentTerms: string | null;
  invoiceAddresseeType: 'billing_name' | 'corporation' | 'clinic';
  note: string | null;
  isActive: boolean;
  customers?: Array<{
    customerId: string;
    customerCode: string;
    clinicName: string;
    medicalCorporationId: string | null;
    medicalCorporationName: string | null;
    validFrom: string;
    validTo: string | null;
  }>;
}

export interface MedicalCorporation {
  id: string;
  corporationCode: string;
  corporationName: string;
  corporationNameKana: string | null;
  postalCode: string | null;
  address: string | null;
  tel: string | null;
  note: string | null;
  isActive: boolean;
}

export interface CustomerBillingAssignment {
  id: string;
  customerId: string;
  billingAccountId: string;
  billingAccountName?: string;
  validFrom: string;
  validTo: string | null;
  isActive: boolean;
}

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
  lines: Array<{ productName: string; quantity: number; unitPrice: number; amount: number; currency: string }>;
  subtotal: number;
  shippingAndDiscount: number;
  tax: number;
  total: number;
  currency: string;
  note: string | null;
  issuerNote: string | null;
}

export interface InvoiceDocument {
  id: string;
  invoiceId: string;
  versionNo: number;
  snapshot: InvoiceDocumentSnapshot;
  generationNote?: string | null;
  generatedAt: string;
  generatedBy: string | null;
  isActive: boolean;
}

export interface InvoiceSendHistory {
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

export type ProfileImageType = 'profile' | 'credential' | 'document';
export interface ProfileImage {
  id:string; title:string; fileName:string; mimeType:string; dataUrl:string;
  imageType?:ProfileImageType; createdAt:string;
}
export interface Doctor {
  id:string; customerId:string; customerName?:string; displayName:string; displayNameKana:string|null;
  department:string|null; email:string|null; tel:string|null; birthDate:string|null;
  gender:'male'|'female'|'other'|'undisclosed'|null; address:string|null; profile:string|null;
  affiliations:string|null; qualifications:string|null; specialty:string|null; treatmentStyle:string|null;
  message:string|null; employeeIdentifier:string|null; employeeNumber:string|null;
  medicalLicenseNo?:string|null;
  status:string;
  isActive:boolean; images:ProfileImage[];
}
export type CustomerAliasKind='ja'|'en'|'kana'|'variant'|'transfer';
export interface CustomerNameAlias {id:string;customerId:string;alias:string;aliasNormalized:string;aliasKind:CustomerAliasKind;isActive:boolean;}

export interface CustomerInformationHistory {
  id: string;
  customerId: string;
  clinicName: string;
  postalCode: string;
  address: string;
  tel: string | null;
  validFrom: string;
  validTo: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface DoctorInformationHistory {
  id: string;
  doctorId: string;
  displayName: string;
  address: string | null;
  tel: string | null;
  validFrom: string;
  validTo: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CustomerProfile {
  customer:Customer;
  doctors:Doctor[];
  representativeDoctor?: Doctor | null;
  medicalCorporation?: MedicalCorporation | null;
  billingAccount?: BillingAccount | null;
  billingAssignments?: CustomerBillingAssignment[];
  images:ProfileImage[];
  addresses:CustomerAddress[];
  aliases:CustomerNameAlias[];
  informationHistories?: CustomerInformationHistory[];
  currentInformation?: {
    clinicName: string;
    postalCode: string;
    address: string;
    tel: string | null;
  } | null;
}

export interface OrderProduct {
  productId: string;
  productCode: string;
  productName: string;
  modelNo: string;
  specNote: string | null;
  unit: string;
  packQty: number;
  unitPrice: number | null;
  listUnitPrice: number | null;
  discountRate: number | null;
  priceSource: 'customer_price' | 'discount_rate' | 'product_new_price' | 'standard' | 'adjustment' | null;
  orderLineType: 'product' | 'shipping' | 'discount';
  selectable: boolean;
}

export interface OrderProductSearchResponse {
  items: OrderProduct[];
  total: number;
  limit: number;
  offset: number;
  customerId: string;
  date: string;
}

export interface CustomerAddress {
  id: string;
  customerId: string;
  shipToName: string;
  postalCode: string;
  address: string;
  recipient: string | null;
  tel: string;
  deliveryNote: string | null;
  isDefault: boolean;
  isActive: boolean;
}

export interface Product {
  id: string;
  productCode: string;
  productName: string;
  productNameKr: string | null;
  productNameEn: string | null;
  modelNo: string;
  supplierId: string;
  supplierName?: string;
  category: string | null;
  material: string | null;
  thickness: string | null;
  lengthMm: number | null;
  specNote: string | null;
  usage: string | null;
  priorityClass: string | null;
  orderLineType?: 'product' | 'shipping' | 'discount';
  adjustmentUnitPrice?: number | null;
  packQty: number;
  unit: string;
  isLotManaged: boolean;
  isExpiryManaged: boolean;
  hsCode: string | null;
  regulatoryInfo: string | null;
  storageCondition: string | null;
  isActive: boolean;
}

export interface Lot {
  id: string;
  productId: string;
  productCode?: string;
  productName?: string;
  lotNo: string;
  expiryDate: string;
  manufacturedDate: string | null;
  purchaseOrderLineId: string | null;
  receivedQty: number;
  onHandQty: number;
  status: string;
  isActive: boolean;
}

export interface TraceabilityDelivery {
  lotNo: string;
  productName: string;
  customerName: string;
  shipToName: string;
  address: string;
  shippedDate: string;
  quantity: number;
  trackingNo: string;
  carrier: string;
}

export interface TraceabilityResponse {
  lotNo: string;
  deliveries: TraceabilityDelivery[];
}

export interface CreateSalesOrderPayload {
  customerId: string;
  shipToId: string;
  customerRequestNote?: string;
  note?: string;
  salesRep?: string | null;
  orderChannel?: string | null;
  dealType?: string | null;
  billingNote?: string | null;
  lines: Array<{
    productId: string;
    quantity: number;
    orderUnit?: string | null;
    pieceQty?: number | null;
    productNote?: string | null;
    unitPrice?: number | null;
  }>;
}

export interface UpdateSalesOrderManagementPayload {
  salesRep?: string | null;
  orderChannel?: string | null;
  dealType?: string | null;
  billingNote?: string | null;
  lines?: Array<{
    id: string;
    orderUnit?: string | null;
    pieceQty?: number | null;
    productNote?: string | null;
    stockCheckStatus?: string | null;
  }>;
}

export interface CreateDomesticShipmentPayload {
  salesOrderId: string;
  carrier: string;
  trackingNo: string;
  shippedDate: string;
  fifoOverrideReason?: string;
  lines: Array<{ salesOrderLineId: string; lotId: string; quantity: number }>;
}

export interface CreateInternationalShipmentPayload {
  purchaseOrderId: string;
  carrier: string;
  blAwbNo: string;
  shippedDate: string;
  transportMode?: string;
  etd?: string;
  eta?: string;
}

export interface CreateDirectShipmentPayload {
  purchaseOrderId: string;
  salesOrderId: string;
  carrier: string;
  blAwbNo?: string;
  carrierBookedDate?: string;
  etd?: string;
  shippedDate?: string;
  scheduledDeliveryDate?: string;
  note?: string;
}

export interface UpdateShipmentPayload {
  carrier?: string | null;
  blAwbNo?: string | null;
  trackingNo?: string | null;
  carrierBookedDate?: string | null;
  etd?: string | null;
  shippedDate?: string | null;
  scheduledDeliveryDate?: string | null;
  note?: string | null;
}

export type OptionListKey =
  | 'progress'
  | 'presence'
  | 'region'
  | 'sales_rep'
  | 'necessity'
  | 'deal_type'
  | 'order_unit'
  | 'order_channel'
  | 'invoice_send_method'
  | 'TransferMethod'
  | 'carrier'
  | 'mhlw_status'
  | 'customs_status'
  | 'note_tag'
  | 'customer_alias_kind';

export interface OptionValue {
  id: string;
  listKey: OptionListKey;
  value: string;
  sortOrder: number;
  note: string | null;
  code: string | null;
  stateKind?: 'progress' | 'irregular' | 'done' | null;
  isActive: boolean;
}

export interface QuotationLine {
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

export interface Quotation {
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
  lines: QuotationLine[];
  createdAt: string;
  updatedAt: string;
}

export interface QuotationSummary {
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

export interface CreateQuotationLinePayload {
  productId: string;
  quantity: number;
  orderUnit?: string | null;
  pieceQty?: number | null;
  unitPrice?: number | null;
  lineNote?: string | null;
}

export interface CreateQuotationPayload {
  quotationNo?: string;
  customerId: string;
  salesRep?: string | null;
  requestedDate?: string | null;
  requestMethod?: string | null;
  sentDate?: string | null;
  note?: string | null;
  lines: CreateQuotationLinePayload[];
}

export interface UpdateQuotationPayload {
  salesRep?: string | null;
  requestedDate?: string | null;
  requestMethod?: string | null;
  sentDate?: string | null;
  note?: string | null;
  lines?: CreateQuotationLinePayload[];
}

export interface OrderManagementRow {
  salesOrderLineId: string;
  salesOrderId: string;
  invoiceNo: string | null;
  invoiceUrl: string | null;
  customerSymbol: string | null;
  clinicName: string;
  salesRep: string | null;
  productName: string;
  quantity: number;
  orderUnit: string | null;
  pieceQty: number | null;
  billingNote: string | null;
  productNote: string | null;
  stockCheckStatus: string | null;
  orderDate: string;
  orderChannel: string | null;
  invoiceSentDate: string | null;
  invoiceSendMethod: string | null;
  paymentAlertDate: string | null;
  dueDate: string | null;
  transferName: string | null;
  invoiceAmount: number | null;
  paymentNotifiedDate: string | null;
  paidDate: string | null;
  poOrderedDate: string | null;
  poNo: string | null;
  dealType: string | null;
  boxStatus: string | null;
  packingListStatus: string | null;
  carrierBookedDate: string | null;
  carrier: string | null;
  scheduledShipDate: string | null;
  shippedDate: string | null;
  scheduledDeliveryDate: string | null;
  importDocsSentDate: string | null;
  mhlwApplicationNo: string | null;
  importDocsReturnedDate: string | null;
  carrierSubmittedDate: string | null;
  blAwbNo: string | null;
  deliveredDate: string | null;
  shippingNote: string | null;
  region: string | null;
  paidPlus21Date: string | null;
  orderPlus21Date: string | null;
  productCode: string;
  payoneerSubmittedDate: string | null;
  statusNotes: string | null;
}

