import type { TodoTaskEntity } from '../entities/todo-task.entity.js';

export interface ITodoTaskRepository {
  sync(businessDate: string, reopenCompleted?: boolean): Promise<void>;
  list(businessDate: string): Promise<TodoTaskEntity[]>;
  create(task: TodoTaskEntity, actorId: string): Promise<TodoTaskEntity>;
  setCompleted(id: string, completed: boolean, actorId: string): Promise<TodoTaskEntity | null>;
}
