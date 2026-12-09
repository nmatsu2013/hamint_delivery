import type { OrderManagementRowEntity } from '../entities/order-management.entity.js';

export type OrderManagementAlert = 'unpaid_overdue' | 'undelivered' | 'no_invoice_sent';

export interface OrderManagementListParams {
  search?: string;
  salesRep?: string;
  orderDateFrom?: string;
  orderDateTo?: string;
  alert?: OrderManagementAlert;
  today: string;
  limit: number;
  offset: number;
}

export interface IOrderManagementRepository {
  list(
    params: OrderManagementListParams,
  ): Promise<{ items: OrderManagementRowEntity[]; total: number }>;
}
