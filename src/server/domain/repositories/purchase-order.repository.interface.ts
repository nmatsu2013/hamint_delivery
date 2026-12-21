import type {
  PurchaseOrderEntity,
  PurchaseOrderLineEntity,
  PurchaseOrderSummaryEntity,
  UpdatePurchaseOrderManagementInput,
  UpdatePurchaseOrderInput,
} from '../entities/purchase-order.entity.js';

export interface PurchaseOrderListParams {
  status?: string;
  customerId?: string;
  orderDateFrom?: string;
  orderDateTo?: string;
  limit: number;
  offset: number;
}

export interface ReceiveUpdateData {
  receivedDate: string;
  goodQty: number;
  defectQty: number;
  damagedQty: number;
  inspectorId: string;
  claimStatus?: string;
  claimNote?: string;
}

export interface IPurchaseOrderRepository {
  findById(id: string): Promise<PurchaseOrderEntity | null>;
  findByPoNo(poNo: string): Promise<PurchaseOrderEntity | null>;
  findByOrderLineId(salesOrderLineId: string): Promise<PurchaseOrderEntity | null>;
  findLineById(purchaseOrderLineId: string): Promise<PurchaseOrderLineEntity | null>;
  findLinesByOrderId(purchaseOrderId: string): Promise<PurchaseOrderLineEntity[]>;
  generatePoNo(date: Date): Promise<string>;
  save(po: PurchaseOrderEntity): Promise<void>;
  updateStatus(id: string, status: string, actorId?: string): Promise<void>;
  cancel(id: string, reason: string, actorId?: string): Promise<void>;
  updateManagement(
    id: string,
    input: UpdatePurchaseOrderManagementInput,
    actorId?: string,
  ): Promise<void>;
  supplierExists(id: string): Promise<boolean>;
  updateEditable(id: string, input: UpdatePurchaseOrderInput, actorId?: string): Promise<void>;
  addLines(id: string, lines: PurchaseOrderLineEntity[], actorId?: string): Promise<void>;
  updateReceived(orderLineId: string, data: ReceiveUpdateData): Promise<void>;
  hasActiveDownstream(id: string): Promise<boolean>;
  delete(id: string, actorId?: string): Promise<void>;
  /** 状態導出に必要な明細と輸送発送有無を取得する。 */
  findWorkflowSignals(id: string): Promise<{
    lines: PurchaseOrderLineEntity[];
    hasShippedTransport: boolean;
  } | null>;
  list(params: PurchaseOrderListParams): Promise<{ items: PurchaseOrderSummaryEntity[]; total: number }>;
}
