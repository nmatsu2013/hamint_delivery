import type { OrderStatusNoteEntity } from '../entities/order-status-note.entity.js';

export interface IOrderStatusNoteRepository {
  /** 有効なメモを日付の昇順で返す。 */
  listBySalesOrderId(salesOrderId: string): Promise<OrderStatusNoteEntity[]>;
  findById(id: string): Promise<OrderStatusNoteEntity | null>;
  create(
    note: { id: string; salesOrderId: string; notedOn: string; content: string; tag?:string|null },
    actorId?: string,
  ): Promise<OrderStatusNoteEntity>;
  /** 物理削除しない（is_active = false）。 */
  deactivate(id: string, actorId?: string): Promise<void>;
}
