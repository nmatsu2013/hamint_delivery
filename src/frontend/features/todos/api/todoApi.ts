import { api } from '../../../lib/apiClient';

export type TodoProcess = 'purchase' | 'billing_payment' | 'import_delivery';
export type TodoTaskKind = 'auto' | 'message';
export interface TodoTask {
  id:string; dedupeKey:string; ruleCode:string; process:TodoProcess; taskKind:TodoTaskKind; title:string; detail:string|null;
  messageSender:string|null; messageRecipient:string|null;
  dueDate:string; dueTime:string; salesOrderId:string|null; purchaseOrderId:string|null;
  importApplicationId:string|null; shipmentId:string|null; customerId:string|null;
  customerName:string|null; orderNo:string|null; productSummary:string|null; requestedDate:string|null;
  status:'open'|'completed'; completionKind:'manual'|'auto'|null; completedAt:string|null;
}
export interface TodoList { businessDate:string; items:TodoTask[]; }
export interface SaveTodoPayload {process:TodoProcess;taskKind:TodoTaskKind;title:string;detail?:string;messageSender?:string;messageRecipient?:string;dueDate:string;dueTime?:string;customerId?:string;salesOrderId?:string}

export function getTodos(){return api.get<TodoList>('/todos')}
export function createTodo(payload:SaveTodoPayload){return api.post<TodoTask>('/todos',payload)}
export function updateTodo(id:string,payload:SaveTodoPayload){return api.patch<TodoTask>(`/todos/${id}`,payload)}
export function regenerateTodos(){return api.post<TodoList>('/todos/regenerate',{})}
export function setTodoCompleted(id:string,completed:boolean){return api.patch<TodoTask>(`/todos/${id}/completion`,{completed})}
