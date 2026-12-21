import { Hono } from 'hono';
import type { AppEnv } from './app-env.js';
import type { Services } from '../service/services.js';
import { parseJson, parseQuery, requireUuid } from './validation.js';
import { SalesOrderListQuerySchema } from './dto/query.schemas.js';
import {
  CreateOrderStatusNoteSchema,
  CreateSalesOrderSchema,
  SaveSalesOrderLineSchema,
  CancelSalesOrderLinesSchema,
  UpdateSalesOrderManagementSchema,
} from './dto/request.schemas.js';

export function createSalesOrderRoutes(services: Services): Hono<AppEnv> {
  const routes = new Hono<AppEnv>();

  routes.get('/', async (c) => {
    const query = parseQuery(c, SalesOrderListQuerySchema);
    const result = await services.salesOrders.list(query);
    return c.json(result);
  });

  routes.get('/:id', async (c) => {
    const id = requireUuid(c.req.param('id'), '受注');
    const result = await services.salesOrders.getFullDetail(id);
    return c.json(result);
  });

  routes.get('/:id/history', async (c) => {
    const id = requireUuid(c.req.param('id'), '受注');
    return c.json(await services.salesOrders.getHistory(id));
  });

  routes.post('/', async (c) => {
    const body = await parseJson(c, CreateSalesOrderSchema);
    const header = c.req.header('Idempotency-Key');
    const idempotencyKey = header ? requireUuid(header, 'Idempotency-Key') : undefined;
    const result = await services.salesOrders.createOrder(body, c.get('actor'), idempotencyKey);
    return c.json(result.order, result.created ? 201 : 200);
  });

  routes.patch('/:id/cancel', async (c) => {
    const id = requireUuid(c.req.param('id'), '受注');
    const order = await services.salesOrders.cancelOrder(id, c.get('actor'));
    return c.json(order);
  });

  routes.patch('/:id/management', async (c) => {
    const id = requireUuid(c.req.param('id'), '受注');
    const body = await parseJson(c, UpdateSalesOrderManagementSchema);
    const order = await services.salesOrders.updateManagement(id, body, c.get('actor'));
    return c.json(order);
  });

  routes.post('/:id/lines', async (c) => {
    const id = requireUuid(c.req.param('id'), '受注');
    const body = await parseJson(c, SaveSalesOrderLineSchema);
    return c.json(await services.salesOrders.addLine(id, body, c.get('actor')), 201);
  });

  routes.patch('/:id/lines/:lineId', async (c) => {
    const id = requireUuid(c.req.param('id'), '受注');
    const lineId = requireUuid(c.req.param('lineId'), '受注明細');
    const body = await parseJson(c, SaveSalesOrderLineSchema);
    return c.json(await services.salesOrders.updateLine(id, lineId, body, c.get('actor')));
  });

  routes.post('/:id/lines/cancel', async (c) => {
    const id = requireUuid(c.req.param('id'), '受注');
    const body = await parseJson(c, CancelSalesOrderLinesSchema);
    return c.json(await services.salesOrders.cancelLines(id, body, c.get('actor')));
  });

  routes.get('/:id/notes', async (c) => {
    const id = requireUuid(c.req.param('id'), '受注');
    const result = await services.salesOrders.listNotes(id);
    return c.json(result);
  });

  routes.post('/:id/notes', async (c) => {
    const id = requireUuid(c.req.param('id'), '受注');
    const body = await parseJson(c, CreateOrderStatusNoteSchema);
    const note = await services.salesOrders.addNote(id, body, c.get('actor'));
    return c.json(note, 201);
  });

  routes.delete('/:id/notes/:noteId', async (c) => {
    const id = requireUuid(c.req.param('id'), '受注');
    const noteId = requireUuid(c.req.param('noteId'), '経過メモ');
    await services.salesOrders.deleteNote(id, noteId, c.get('actor'));
    return c.body(null, 204);
  });

  return routes;
}
