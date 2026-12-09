export interface OrderStatusNoteEntity {
  id: string;
  salesOrderId: string;
  notedOn: string;
  content: string;
  tag: string | null;
  createdBy: string | null;
  createdAt: string;
}

export interface CreateOrderStatusNoteInput {
  notedOn?: string;
  content: string;
  tag?: string | null;
}
