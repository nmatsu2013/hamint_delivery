/** option_values.list_key の一覧（edit_migration.md 2.3） */
export const OPTION_LIST_KEYS = [
  'progress', // 未 / 済 / 不要        → sales_order_lines.stock_check_status
  'presence', // 有 / 無               → purchase_orders.box_status, packing_list_status
  'region', // 東 / 西               → customers.region
  'sales_rep', // 市山 / 小林 / 両方 / 福田 → sales_orders.sales_rep, quotations.sales_rep
  'necessity', // 要 / 不要（今は未使用）
  'deal_type', // サンプル / 初回取引     → sales_orders.deal_type
  'order_unit', // パウチ / 個 / 箱 …      → sales_order_lines.order_unit, quotation_lines.order_unit
  'order_channel', // mail / fax / line …     → sales_orders.order_channel, quotations.request_method
  'invoice_send_method', // mail / fax / 郵送 …     → invoices.send_method
  'TransferMethod', // 銀行振込 …          → payments.method
  'carrier', // DHL / UPS / EMS / Fedex → shipments.carrier（直送のみ必須チェック）
  'mhlw_status',
  'customs_status',
  'note_tag',
  'customer_alias_kind', // ja / kana / en / transfer / variant の表示用途
] as const;
export type OptionListKey = (typeof OPTION_LIST_KEYS)[number];

export function isOptionListKey(value: string): value is OptionListKey {
  return (OPTION_LIST_KEYS as readonly string[]).includes(value);
}

export interface OptionValueEntity {
  id: string;
  listKey: OptionListKey;
  value: string;
  sortOrder: number;
  note: string | null;
  code: string | null;
  stateKind: 'progress' | 'irregular' | 'done' | null;
  isActive: boolean;
}
