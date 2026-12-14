import type { TodoTaskEntity } from '../entities/todo-task.entity.js';

export interface ITodoTaskRepository {
  sync(businessDate: string, reopenCompleted?: boolean): Promise<void>;
  list(businessDate: string): Promise<TodoTaskEntity[]>;
  findById(id: string): Promise<TodoTaskEntity | null>;
  create(task: TodoTaskEntity, actorId: string): Promise<TodoTaskEntity>;
  update(task: TodoTaskEntity, actorId: string): Promise<TodoTaskEntity | null>;
  setCompleted(id: string, completed: boolean, actorId: string): Promise<TodoTaskEntity | null>;
}
