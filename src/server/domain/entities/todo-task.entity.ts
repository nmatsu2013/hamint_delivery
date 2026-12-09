export type TodoProcess = 'purchase' | 'billing_payment' | 'import_delivery';
export type TodoStatus = 'open' | 'completed';

export interface TodoTaskEntity {
  id: string;
  dedupeKey: string;
  ruleCode: string;
  process: TodoProcess;
  title: string;
  detail: string | null;
  dueDate: string;
  dueTime: string;
  salesOrderId: string | null;
  purchaseOrderId: string | null;
  importApplicationId: string | null;
  shipmentId: string | null;
  customerId: string | null;
  customerName: string | null;
  orderNo: string | null;
  productSummary: string | null;
  requestedDate: string | null;
  status: TodoStatus;
  completionKind: 'manual' | 'auto' | null;
  completedAt: string | null;
}

export interface TodoTaskListResult {
  businessDate: string;
  items: TodoTaskEntity[];
}

export interface CreateTodoTaskInput {
  process: TodoProcess;
  title: string;
  detail?: string;
  dueDate: string;
  dueTime?: string;
  customerId?: string;
  salesOrderId?: string;
}
