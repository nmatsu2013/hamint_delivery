/**
 * DB の物理値は日本語ラベル（spec 2.2 の画面表示値）で保持する。
 * API では英語コード / 日本語ラベルのどちらも受け付ける。
 */

export const SALES_ORDER_STATUS = {
  RECEIVED: '受付',
  ORDERED: '発注済',
  IN_TRANSIT: '輸入・輸送中',
  ARRIVED: '入荷済',
  SHIPPED: '出荷済',
  COMPLETED: '完了',
  CANCELLED: '取消',
} as const;
export type SalesOrderStatus = (typeof SALES_ORDER_STATUS)[keyof typeof SALES_ORDER_STATUS];

export const SALES_ORDER_LINE_STATUS = {
  RECEIVED: '受付',
  ORDERED: '発注済',
  IN_TRANSIT: '輸送中',
  ARRIVED: '入荷済',
  SHIPPED: '出荷済',
  COMPLETED: '完了',
  CANCELLED: '取消',
} as const;
export type SalesOrderLineStatus = (typeof SALES_ORDER_LINE_STATUS)[keyof typeof SALES_ORDER_LINE_STATUS];

export const PURCHASE_ORDER_STATUS = {
  DRAFT: '下書き',
  ORDERED: '発注済',
  DELIVERING: '配達中',
  PARTIALLY_RECEIVED: '一部入荷',
  RECEIVED: '入荷完了',
  CANCELLED: '取消',
} as const;
export type PurchaseOrderStatus = (typeof PURCHASE_ORDER_STATUS)[keyof typeof PURCHASE_ORDER_STATUS];

export const IMPORT_APPLICATION_STATUS = {
  PREPARING: '書類準備中',
  APPLIED: '申請済',
  REVIEWING: '確認中',
  APPROVED: '承認',
  REJECTED: '差戻し',
} as const;
export type ImportApplicationStatus =
  (typeof IMPORT_APPLICATION_STATUS)[keyof typeof IMPORT_APPLICATION_STATUS];

export const SHIPMENT_STATUS = {
  PREPARING: '準備中',
  SHIPPED: '発送済',
  DELIVERED: '納品済',
  UNDELIVERED: '不達',
} as const;
export type ShipmentStatus = (typeof SHIPMENT_STATUS)[keyof typeof SHIPMENT_STATUS];

export const INVOICE_STATUS = {
  UNBILLED: '未請求',
  ISSUED: '請求済',
  PARTIALLY_PAID: '一部入金',
  PAID: '入金済',
} as const;
export type InvoiceStatus = (typeof INVOICE_STATUS)[keyof typeof INVOICE_STATUS];

export const PAYMENT_STATUS = {
  UNPAID: 'unpaid',
  NOTIFIED: 'notified',
  HOLD_INFO_REQUIRED: 'hold_info_required',
  HOLD_NORMAL: 'hold_normal',
  PAID: 'paid',
  CANCELLED: 'cancelled',
} as const;
export type PaymentStatus = (typeof PAYMENT_STATUS)[keyof typeof PAYMENT_STATUS];
export const PAYMENT_STATUS_LABEL: Record<PaymentStatus, string> = {
  unpaid: '未入金',
  notified: 'Clinicからの振込通知受信',
  hold_info_required: 'Payoneer保留（追加情報要求）',
  hold_normal: 'Payoneer保留',
  paid: '入金済み',
  cancelled: '取消',
};
export const PAYMENT_STATUS_TRANSITIONS: Record<PaymentStatus, readonly PaymentStatus[]> = {
  unpaid: ['notified', 'hold_info_required', 'hold_normal', 'paid', 'cancelled'],
  notified: ['hold_info_required', 'hold_normal', 'paid', 'cancelled'],
  hold_info_required: ['hold_normal', 'paid', 'cancelled'],
  hold_normal: ['hold_info_required', 'paid', 'cancelled'],
  paid: [],
  cancelled: ['unpaid'],
};
export function canTransitionPaymentStatus(from: PaymentStatus, to: PaymentStatus): boolean {
  return from === to || PAYMENT_STATUS_TRANSITIONS[from].includes(to);
}

export const MHLW_STATUS_CODE = {
  PREPARING: 'preparing', APPLIED: 'applied', RETURNED: 'returned', DEFICIENT: 'deficient',
  RESUBMITTED: 'resubmitted', CONFIRMED: 'confirmed',
} as const;
export const CUSTOMS_STATUS_CODE = {
  NOT_STARTED: 'not_started', DOCS_SENT: 'docs_sent', DEFICIENT: 'deficient',
  REFUSED: 'refused', CLEARED: 'cleared',
} as const;

export const LOT_STATUS = {
  AVAILABLE: '使用可',
  ON_HOLD: '保留',
  RECALLED: '回収',
} as const;
export type LotStatus = (typeof LOT_STATUS)[keyof typeof LOT_STATUS];

export const SHIPMENT_DIRECTION = {
  DOMESTIC: 'domestic',
  INTERNATIONAL: 'international',
  DIRECT: 'direct',
} as const;
export type ShipmentDirection = (typeof SHIPMENT_DIRECTION)[keyof typeof SHIPMENT_DIRECTION];

export const SHIPMENT_DIRECTION_LABEL: Record<ShipmentDirection, string> = {
  domestic: '国内配送',
  international: '国際輸送',
  direct: '直送（国際宅配）',
};

export const INVOICE_TYPE = { PER_ORDER: 'per_order', MONTHLY: 'monthly' } as const;
export type InvoiceType = (typeof INVOICE_TYPE)[keyof typeof INVOICE_TYPE];

export const BILLING_CYCLE = { PER_ORDER: 'per_order', MONTHLY: 'monthly' } as const;
export type BillingCycle = (typeof BILLING_CYCLE)[keyof typeof BILLING_CYCLE];

/** 締め日 31 は「月末締め」を表す */
export const MONTH_END_CLOSING_DAY = 31;

export const LOT_MOVEMENT_TYPE = {
  RECEIPT: 'receipt',
  SHIPMENT: 'shipment',
  RETURN: 'return',
  DISPOSAL: 'disposal',
  ADJUSTMENT: 'adjustment',
} as const;
export type LotMovementType = (typeof LOT_MOVEMENT_TYPE)[keyof typeof LOT_MOVEMENT_TYPE];

export const LOT_MOVEMENT_TYPE_LABEL: Record<LotMovementType, string> = {
  receipt: '入荷',
  shipment: '出荷',
  return: '返品',
  disposal: '廃棄',
  adjustment: '調整',
};

export const PURCHASE_ORDER_STATUS_OPTIONS = Object.values(PURCHASE_ORDER_STATUS);
export const SALES_ORDER_STATUS_OPTIONS = Object.values(SALES_ORDER_STATUS);
export const IMPORT_APPLICATION_STATUS_OPTIONS = Object.values(IMPORT_APPLICATION_STATUS);
export const INVOICE_STATUS_OPTIONS = Object.values(INVOICE_STATUS);
