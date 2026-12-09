import type { ShipmentDirection, ShipmentStatus } from './status.js';

export interface ShipmentLineEntity {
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

export interface ShipmentEntity {
  id: string;
  shipmentNo: string;
  direction: ShipmentDirection;
  salesOrderId: string | null;
  shipToId: string | null;
  purchaseOrderId: string | null;
  shippedDate: string | null;
  carrier: string | null;
  trackingNo: string | null;
  deliveredDate: string | null;
  status: ShipmentStatus;
  transportMode: string | null;
  blAwbNo: string | null;
  etd: string | null;
  eta: string | null;
  carrierBookedDate: string | null; // carrier_booked_date（AA 輸送業者予約日）
  scheduledDeliveryDate: string | null; // scheduled_delivery_date（AE 配達予定日）
  note: string | null; // note（AL 配送に関する備考）
  isActive: boolean;
  lines: ShipmentLineEntity[];
  createdAt: string;
  updatedAt: string;
}

export interface ShipmentSummaryEntity {
  id: string;
  shipmentNo: string;
  direction: ShipmentDirection;
  directionLabel: string;
  status: ShipmentStatus;
  shippedDate: string | null;
  deliveredDate: string | null;
  carrier: string | null;
  trackingNo: string | null;
  orderNo?: string;
  poNo?: string;
  totalQuantity: number;
}

export type DeliveryScheduleStatus = 'scheduled' | 'delivering' | 'delivered' | 'cancelled';

export interface DeliveryScheduleEntity {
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
  status: DeliveryScheduleStatus;
  assigneeName: string | null;
  quantity: number;
  note: string | null;
}

export interface CreateInternationalShipmentInput {
  purchaseOrderId: string;
  carrier: string;
  blAwbNo: string;
  shippedDate: string;
  transportMode?: string;
  etd?: string;
  eta?: string;
}

export interface CreateDomesticShipmentLineInput {
  salesOrderLineId: string;
  lotId: string;
  quantity: number;
}

export interface CreateDomesticShipmentInput {
  salesOrderId: string;
  carrier: string;
  trackingNo: string;
  shippedDate: string;
  fifoOverrideReason?: string;
  lines: CreateDomesticShipmentLineInput[];
}

export interface DomesticShipmentResult {
  shipment: ShipmentEntity;
  alreadyProcessed: boolean;
}

export interface CreateDirectShipmentInput {
  purchaseOrderId: string;
  salesOrderId: string;
  carrier: string; // option 'carrier' に存在すること
  blAwbNo?: string; // 予約だけの段階では未定でよい
  carrierBookedDate?: string;
  etd?: string; // 発送予定日（AC）
  shippedDate?: string; // 発送日（AD）。入っていれば status = '発送済'、無ければ '準備中'
  scheduledDeliveryDate?: string;
  note?: string;
}

/** 部分更新。undefined は変更しない、null は空にする */
export interface UpdateShipmentInput {
  carrier?: string | null;
  blAwbNo?: string | null;
  carrierBookedDate?: string | null;
  etd?: string | null;
  shippedDate?: string | null;
  scheduledDeliveryDate?: string | null;
  note?: string | null;
}

/** リポジトリの部分更新用（サービス内部で status / trackingNo も更新する）。 */
export interface UpdateShipmentRecord extends UpdateShipmentInput {
  trackingNo?: string | null;
  status?: string;
}
