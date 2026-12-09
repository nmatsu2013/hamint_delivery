import type {
  ShipmentEntity,
  DeliveryScheduleEntity,
  ShipmentLineEntity,
  ShipmentSummaryEntity,
  UpdateShipmentRecord,
} from '../entities/shipment.entity.js';
import type { ShipmentDirection } from '../entities/status.js';

export interface ShipmentListParams {
  direction?: ShipmentDirection;
  limit: number;
  offset: number;
}

export interface IShipmentRepository {
  save(shipment: ShipmentEntity, lines: ShipmentLineEntity[]): Promise<void>;
  findById(id: string): Promise<ShipmentEntity | null>;
  findByShipmentNo(shipmentNo: string): Promise<ShipmentEntity | null>;
  findExistingByOrderLine(salesOrderLineId: string): Promise<ShipmentEntity[]>;
  findBySalesOrderId(salesOrderId: string): Promise<ShipmentEntity[]>;
  findBySalesOrderAndTracking(salesOrderId: string, trackingNo: string): Promise<ShipmentEntity | null>;
  /** 国際輸送・直送（direction in ('international','direct')）の最初の 1 件 */
  findByPurchaseOrderId(purchaseOrderId: string): Promise<ShipmentEntity | null>;
  /** 直送（direction = 'direct'）の 1 件（冪等チェック用） */
  findDirectByPurchaseOrderId(purchaseOrderId: string): Promise<ShipmentEntity | null>;
  getShippedQuantityByLine(salesOrderLineId: string): Promise<number>;
  generateShipmentNo(direction: ShipmentDirection, date: Date): Promise<string>;
  list(params: ShipmentListParams): Promise<{ items: ShipmentSummaryEntity[]; total: number }>;
  listSchedules(customerId: string, dateFrom: string, dateTo: string): Promise<DeliveryScheduleEntity[]>;
  markDelivered(id: string, deliveredDate: string, actorId?: string): Promise<void>;
  /** 部分更新。undefined のキーは変更しない。 */
  update(id: string, input: UpdateShipmentRecord, actorId?: string): Promise<void>;
}
