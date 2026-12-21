import type { PurchaseOrderStatus } from './status.js';

export interface PurchaseOrderLineEntity {
  id: string;
  purchaseOrderId: string;
  productId: string;
  productCode?: string;
  productName?: string;
  modelNo?: string;
  quantity: number;
  unitCost: number;
  currency: string;
  salesOrderLineId: string | null;
  appliedHsCode: string | null;
  dutyRate: number | null;
  dutyAmount: number | null;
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

export interface PurchaseOrderEntity {
  id: string;
  poNo: string;
  supplierId: string;
  supplierName?: string;
  orderedDate: string;
  /** 旧列（互換期間用） */
  promisedDate: string | null;
  /** 納期予定日（発送予定日） */
  scheduledShipDate: string | null;
  /** 納期確定日（発送確定日） */
  confirmedShipDate: string | null;
  cancelReason?: string | null;
  cancelledAt?: string | null;
  currency: string;
  totalAmount: number;
  status: PurchaseOrderStatus;
  note: string | null;
  boxStatus: string | null;
  packingListStatus: string | null;
  payoneerSubmittedDate: string | null;
  isActive: boolean;
  lines: PurchaseOrderLineEntity[];
  createdAt: string;
  updatedAt: string;
}

export interface PurchaseOrderSummaryEntity {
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
  status: PurchaseOrderStatus;
  boxStatus: string | null;
  packingListStatus: string | null;
  payoneerSubmittedDate: string | null;
  lineCount: number;
  totalQuantity: number;
}

export interface UpdatePurchaseOrderManagementInput {
  boxStatus?: string | null;
  packingListStatus?: string | null;
  payoneerSubmittedDate?: string | null;
}

export interface UpdatePurchaseOrderInput {
  supplierId: string;
  orderedDate: string;
  scheduledShipDate: string | null;
  confirmedShipDate: string | null;
  currency: string;
  note: string | null;
  boxStatus: string | null;
  packingListStatus: string | null;
  payoneerSubmittedDate: string | null;
  lines: Array<{ id: string; quantity: number; unitCost: number }>;
  newSalesOrderLineIds?: string[];
}

export interface CancelPurchaseOrderInput {
  reason: string;
}

export interface CreatePurchaseOrderInput {
  salesOrderLineIds: string[];
  scheduledShipDate?: string;
  note?: string;
  prepaymentOverride?: { reason: string };
}

export interface InspectAndReceiveInput {
  poLineId: string;
  receivedDate: string;
  goodQty: number;
  defectQty: number;
  damagedQty: number;
  lotNo?: string;
  expiryDate?: string;
  manufacturedDate?: string;
  claimStatus?: string;
  claimNote?: string;
}

export interface InspectAndReceiveResult {
  purchaseOrderId: string;
  purchaseOrderLineId: string;
  productId: string;
  orderLineStatus: string;
  lot: import('./lot.entity.js').LotEntity | null;
}
