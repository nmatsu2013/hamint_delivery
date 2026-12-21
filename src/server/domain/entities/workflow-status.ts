import { PURCHASE_ORDER_STATUS, type PurchaseOrderStatus } from './status.js';

export interface PurchaseOrderWorkflowLine {
  quantity: number;
  receivedDate: string | null;
  goodQty: number | null;
  defectQty: number | null;
  damagedQty: number | null;
}

export interface PurchaseOrderWorkflowInput {
  /** 現在の状態。取消は専用操作でのみ設定する。 */
  currentStatus: PurchaseOrderStatus;
  lines: readonly PurchaseOrderWorkflowLine[];
  /** 紐づく国際輸送または直送が発送済みか */
  hasShippedTransport: boolean;
}

export function isPurchaseOrderLineReceived(line: PurchaseOrderWorkflowLine): boolean {
  if (!line.receivedDate) return false;
  const inspected = (line.goodQty ?? 0) + (line.defectQty ?? 0) + (line.damagedQty ?? 0);
  return inspected >= line.quantity;
}

/**
 * 発注状態をイベントから導出する（GAP-05）。
 * 取消は汎用編集ではなく取消専用操作で設定するため、ここでは維持する。
 */
export function derivePurchaseOrderStatus(input: PurchaseOrderWorkflowInput): PurchaseOrderStatus {
  if (input.currentStatus === PURCHASE_ORDER_STATUS.CANCELLED) {
    return PURCHASE_ORDER_STATUS.CANCELLED;
  }
  if (input.lines.length > 0) {
    const receivedCount = input.lines.filter(isPurchaseOrderLineReceived).length;
    if (receivedCount === input.lines.length) {
      return PURCHASE_ORDER_STATUS.RECEIVED;
    }
    if (receivedCount > 0) {
      return PURCHASE_ORDER_STATUS.PARTIALLY_RECEIVED;
    }
  }
  if (input.hasShippedTransport) {
    return PURCHASE_ORDER_STATUS.DELIVERING;
  }
  if (input.currentStatus === PURCHASE_ORDER_STATUS.DRAFT) {
    return PURCHASE_ORDER_STATUS.DRAFT;
  }
  return PURCHASE_ORDER_STATUS.ORDERED;
}
