import type {
  SalesOrderEntity,
  SalesOrderLineEntity,
  SalesOrderSummaryEntity,
  UpdateSalesOrderManagementInput,
} from '../entities/sales-order.entity.js';

/** `POST /api/sales-orders` のIdempotency-Key保存情報。 */
export interface SalesOrderIdempotencyInput {
  actorId: string;
  key: string;
  requestHash: string;
}

export interface SalesOrderIdempotencyRecord {
  orderId: string;
  requestHash: string;
}

export interface SalesOrderListParams {
  customer?: string;
  customerId?: string;
  productId?: string;
  requestedDate?: string;
  status?: string;
  orderDateFrom?: string;
  orderDateTo?: string;
  purchaseOrderDate?: string;
  arrivalDate?: string;
  receivedDate?: string;
  search?: string;
  limit: number;
  offset: number;
}

export interface ISalesOrderRepository {
  findById(id: string): Promise<SalesOrderEntity | null>;
  findByOrderNo(orderNo: string): Promise<SalesOrderEntity | null>;
  list(params: SalesOrderListParams): Promise<{ items: SalesOrderSummaryEntity[]; total: number }>;
  generateOrderNo(date: Date): Promise<string>;
  save(order: SalesOrderEntity, idempotency?: SalesOrderIdempotencyInput): Promise<void>;
  /** Idempotency-Keyで作成済みの受注を取得する（actorごとに一意）。 */
  findByIdempotency(actorId: string, key: string): Promise<SalesOrderIdempotencyRecord | null>;
  updateStatus(id: string, status: string, actorId?: string): Promise<void>;
  updateLineStatus(id: string, status: string, actorId?: string): Promise<void>;
  findLinesByIds(ids: string[]): Promise<SalesOrderLineEntity[]>;
  findLinesByOrderId(orderId: string): Promise<SalesOrderLineEntity[]>;
  findOrderIdsByLineIds(lineIds: string[]): Promise<string[]>;
  cancel(id: string, actorId?: string): Promise<void>;
  /** 運用列の部分更新（undefined は変更しない）。明細は id と受注 ID が一致する行だけ更新する。 */
  updateManagement(
    id: string,
    input: UpdateSalesOrderManagementInput,
    actorId?: string,
  ): Promise<void>;
  countByOrderDate(date: string): Promise<number>;
  countByStatus(status: string): Promise<number>;
  /** ステータス別件数（ダッシュボード集計用）。 */
  countByStatuses(): Promise<Record<string, number>>;
  /** 指定月（YYYY-MM）の受注件数。 */
  countByOrderMonth(month: string): Promise<number>;
}
