import { ValidationError } from '../domain/errors/domain.error.js';
import type { OrderManagementAlert } from '../domain/repositories/order-management.repository.interface.js';
import type { IUnitOfWork } from '../domain/repositories/unit-of-work.interface.js';
import { clampPageSize, parseOffset } from '../config/constants.js';
import { todayInTokyo } from '../config/date.js';

export interface OrderManagementListQuery {
  search?: string;
  salesRep?: string;
  orderDateFrom?: string;
  orderDateTo?: string;
  alert?: OrderManagementAlert;
  limit?: number;
  offset?: number;
}

export class OrderManagementService {
  constructor(private readonly uow: IUnitOfWork) {}

  async list(query: OrderManagementListQuery) {
    if (query.orderDateFrom && query.orderDateTo && query.orderDateFrom > query.orderDateTo) {
      throw new ValidationError('受注日の開始日は終了日以前を指定してください');
    }
    const limit = clampPageSize(query.limit);
    const offset = parseOffset(query.offset);
    const result = await this.uow.repos.orderManagement.list({
      search: query.search?.trim() || undefined,
      salesRep: query.salesRep?.trim() || undefined,
      orderDateFrom: query.orderDateFrom,
      orderDateTo: query.orderDateTo,
      alert: query.alert,
      today: todayInTokyo(),
      limit,
      offset,
    });
    return { ...result, limit, offset };
  }
}
