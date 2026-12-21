import type { PurchaseOrderStatus } from '../domain/entities/status.js';
import { derivePurchaseOrderStatus } from '../domain/entities/workflow-status.js';
import type { RepositoryContext } from '../domain/repositories/unit-of-work.interface.js';

/**
 * 発注・輸送・検品の更新後に、発注状態をイベントから再導出して保存する（GAP-05）。
 * 取消は専用操作で設定するため、ここでは取消を維持する。
 */
export async function recalculatePurchaseOrderStatus(
  repos: RepositoryContext,
  purchaseOrderId: string,
  actorId?: string,
): Promise<PurchaseOrderStatus | null> {
  if (
    typeof repos.purchaseOrders?.findById !== 'function' ||
    typeof repos.purchaseOrders?.findWorkflowSignals !== 'function'
  ) {
    return null;
  }
  const po = await repos.purchaseOrders.findById(purchaseOrderId);
  if (!po) return null;
  const signals = await repos.purchaseOrders.findWorkflowSignals(purchaseOrderId);
  if (!signals) return null;
  const next = derivePurchaseOrderStatus({
    currentStatus: po.status,
    lines: signals.lines.map((line) => ({
      quantity: line.quantity,
      receivedDate: line.receivedDate,
      goodQty: line.goodQty,
      defectQty: line.defectQty,
      damagedQty: line.damagedQty,
    })),
    hasShippedTransport: signals.hasShippedTransport,
  });
  if (next !== po.status) {
    await repos.purchaseOrders.updateStatus(purchaseOrderId, next, actorId);
  }
  return next;
}
