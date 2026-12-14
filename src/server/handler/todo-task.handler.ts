import { Hono } from 'hono';
import { z } from 'zod';
import type { AppEnv } from './app-env.js';
import type { Services } from '../service/services.js';
import { parseJson, requireUuid } from './validation.js';

const CompletionSchema = z.object({ completed: z.boolean() });
const CreateTodoSchema = z.object({
  process: z.enum(['purchase','billing_payment','import_delivery']),
  taskKind: z.enum(['auto','message']).optional(),
  title: z.string().trim().min(1).max(200),
  detail: z.string().trim().max(2000).optional(),
  messageSender: z.string().trim().max(100).optional(),
  messageRecipient: z.string().trim().max(100).optional(),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  dueTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional(),
  customerId: z.string().uuid().optional(),
  salesOrderId: z.string().uuid().optional(),
});

export function createTodoTaskRoutes(services: Services): Hono<AppEnv> {
  const routes = new Hono<AppEnv>();
  routes.get('/', async (c) => c.json(await services.todoTasks.list()));
  routes.post('/regenerate', async (c) => c.json(await services.todoTasks.regenerate()));
  routes.post('/', async (c) => {
    const input = await parseJson(c, CreateTodoSchema);
    return c.json(await services.todoTasks.create(input, c.get('actor')), 201);
  });
  routes.patch('/:id/completion', async (c) => {
    const id = requireUuid(c.req.param('id'), 'TODO');
    const input = await parseJson(c, CompletionSchema);
    return c.json(await services.todoTasks.setCompleted(id, input.completed, c.get('actor')));
  });
  routes.patch('/:id', async (c) => {
    const id = requireUuid(c.req.param('id'), 'TODO');
    const input = await parseJson(c, CreateTodoSchema);
    return c.json(await services.todoTasks.update(id, input, c.get('actor')));
  });
  return routes;
}
