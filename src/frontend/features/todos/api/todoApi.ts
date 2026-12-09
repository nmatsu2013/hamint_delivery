import { api } from '../../../lib/apiClient';

export type TodoProcess = 'purchase' | 'billing_payment' | 'import_delivery';
export interface TodoTask {
  id:string; dedupeKey:string; ruleCode:string; process:TodoProcess; title:string; detail:string|null;
  dueDate:string; dueTime:string; salesOrderId:string|null; purchaseOrderId:string|null;
  importApplicationId:string|null; shipmentId:string|null; customerId:string|null;
  customerName:string|null; orderNo:string|null; productSummary:string|null; requestedDate:string|null;
  status:'open'|'completed'; completionKind:'manual'|'auto'|null; completedAt:string|null;
}
export interface TodoList { businessDate:string; items:TodoTask[]; }

export function getTodos(){return api.get<TodoList>('/todos')}
export function createTodo(payload:{process:TodoProcess;title:string;detail?:string;dueDate:string;dueTime?:string;customerId?:string;salesOrderId?:string}){return api.post<TodoTask>('/todos',payload)}
export function regenerateTodos(){return api.post<TodoList>('/todos/regenerate',{})}
export function setTodoCompleted(id:string,completed:boolean){return api.patch<TodoTask>(`/todos/${id}/completion`,{completed})}
