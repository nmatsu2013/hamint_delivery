import { randomUUID } from 'node:crypto';
import { isValidDateString, todayInTokyo } from '../config/date.js';
import { NotFoundError, ValidationError } from '../domain/errors/domain.error.js';
import type { Actor } from '../domain/entities/actor.entity.js';
import type { CreateTodoTaskInput, TodoTaskEntity, TodoTaskListResult, UpdateTodoTaskInput } from '../domain/entities/todo-task.entity.js';
import type { IUnitOfWork } from '../domain/repositories/unit-of-work.interface.js';

export class TodoTaskService {
  constructor(private readonly uow: IUnitOfWork) {}

  async list(): Promise<TodoTaskListResult> {
    const businessDate = todayInTokyo();
    return this.uow.run(async (repos) => {
      await repos.todoTasks.sync(businessDate);
      return { businessDate, items: await repos.todoTasks.list(businessDate) };
    });
  }

  async regenerate(): Promise<TodoTaskListResult> {
    const businessDate = todayInTokyo();
    return this.uow.run(async (repos) => {
      await repos.todoTasks.sync(businessDate, true);
      return { businessDate, items: await repos.todoTasks.list(businessDate) };
    });
  }

  async setCompleted(id: string, completed: boolean, actor: Actor): Promise<TodoTaskEntity> {
    const task = await this.uow.run((repos) => repos.todoTasks.setCompleted(id, completed, actor.id), actor);
    if (!task) throw new NotFoundError('TODO', id);
    return task;
  }

  async create(input: CreateTodoTaskInput, actor: Actor): Promise<TodoTaskEntity> {
    const title = input.title.trim();
    const taskKind = input.taskKind ?? 'message';
    const messageSender = input.messageSender?.trim() || null;
    const messageRecipient = input.messageRecipient?.trim() || null;
    if (!title) throw new ValidationError('やることを入力してください');
    if (taskKind === 'message' && !messageSender) throw new ValidationError('伝言タスクの作成者を入力してください');
    if (!isValidDateString(input.dueDate)) throw new ValidationError('期限日の形式が不正です');
    const dueTime = input.dueTime?.trim() || '10:00';
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(dueTime)) throw new ValidationError('期限時刻の形式が不正です');
    return this.uow.run(async (repos) => {
      const order = input.salesOrderId
        ? await repos.salesOrders.findById(input.salesOrderId)
        : null;
      if (input.salesOrderId && !order) throw new NotFoundError('受注', input.salesOrderId);
      const customerId = order?.customerId ?? input.customerId;
      const customer = customerId ? await repos.customers.findById(customerId) : null;
      if (input.customerId && !customer) throw new NotFoundError('顧客', input.customerId);
      if (order && input.customerId && order.customerId !== input.customerId) {
        throw new ValidationError('選択した受注は指定した顧客に紐づいていません');
      }
      const id = randomUUID();
      return repos.todoTasks.create({
        id,
        dedupeKey: `manual:${id}`,
        ruleCode: 'manual_task',
        process: input.process,
        taskKind,
        title,
        detail: input.detail?.trim() || null,
        messageSender,
        messageRecipient,
        dueDate: input.dueDate,
        dueTime,
        salesOrderId: order?.id ?? null,
        purchaseOrderId: null,
        importApplicationId: null,
        shipmentId: null,
        customerId: customerId ?? null,
        customerName: order?.customerName ?? customer?.clinicName ?? null,
        orderNo: order?.orderNo ?? null,
        productSummary: order
          ? order.lines.map((line) => `${line.productName ?? line.productCode ?? '製品'} ×${line.quantity}`).join('、')
          : null,
        requestedDate: order?.requestedDate ?? null,
        status: 'open',
        completionKind: null,
        completedAt: null,
      }, actor.id);
    }, actor);
  }

  async update(id: string, input: UpdateTodoTaskInput, actor: Actor): Promise<TodoTaskEntity> {
    const title = input.title.trim();
    const taskKind = input.taskKind ?? 'message';
    const messageSender = input.messageSender?.trim() || null;
    const messageRecipient = input.messageRecipient?.trim() || null;
    if (!title) throw new ValidationError('やることを入力してください');
    if (taskKind === 'message' && !messageSender) throw new ValidationError('伝言タスクの作成者を入力してください');
    if (!isValidDateString(input.dueDate)) throw new ValidationError('期限日の形式が不正です');
    const dueTime = input.dueTime?.trim() || '10:00';
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(dueTime)) throw new ValidationError('期限時刻の形式が不正です');
    return this.uow.run(async (repos) => {
      const existing = await repos.todoTasks.findById(id);
      if (!existing) throw new NotFoundError('TODO', id);
      const order = input.salesOrderId ? await repos.salesOrders.findById(input.salesOrderId) : null;
      if (input.salesOrderId && !order) throw new NotFoundError('受注', input.salesOrderId);
      const customerId = order?.customerId ?? input.customerId;
      const customer = customerId ? await repos.customers.findById(customerId) : null;
      if (input.customerId && !customer) throw new NotFoundError('顧客', input.customerId);
      if (order && input.customerId && order.customerId !== input.customerId) {
        throw new ValidationError('選択した受注は指定した顧客に紐づいていません');
      }
      const updated = await repos.todoTasks.update({
        ...existing,
        process: input.process,
        taskKind,
        title,
        detail: input.detail?.trim() || null,
        messageSender,
        messageRecipient,
        dueDate: input.dueDate,
        dueTime,
        salesOrderId: order?.id ?? null,
        customerId: customerId ?? null,
        customerName: order?.customerName ?? customer?.clinicName ?? null,
        orderNo: order?.orderNo ?? null,
        productSummary: order
          ? order.lines.map((line) => `${line.productName ?? line.productCode ?? '製品'} ×${line.quantity}`).join('、')
          : null,
        requestedDate: order?.requestedDate ?? null,
      }, actor.id);
      if (!updated) throw new NotFoundError('TODO', id);
      return updated;
    }, actor);
  }
}
