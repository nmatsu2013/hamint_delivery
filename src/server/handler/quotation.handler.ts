import { Hono } from 'hono';
import type { AppEnv } from './app-env.js';
import type { Services } from '../service/services.js';
import { parseJson, parseQuery, requireUuid } from './validation.js';
import { QuotationListQuerySchema } from './dto/query.schemas.js';
import {
  ConvertQuotationSchema,
  CreateQuotationSchema,
  UpdateQuotationSchema,
} from './dto/request.schemas.js';

export function createQuotationRoutes(services: Services): Hono<AppEnv> {
  const routes = new Hono<AppEnv>();

  routes.get('/', async (c) => {
    const query = parseQuery(c, QuotationListQuerySchema);
    const result = await services.quotations.list(query);
    return c.json(result);
  });

  routes.get('/:id', async (c) => {
    const id = requireUuid(c.req.param('id'), '見積');
    const result = await services.quotations.getDetail(id);
    return c.json(result);
  });

  routes.post('/', async (c) => {
    const body = await parseJson(c, CreateQuotationSchema);
    const result = await services.quotations.create(body, c.get('actor'));
    return c.json(result, 201);
  });

  routes.patch('/:id', async (c) => {
    const id = requireUuid(c.req.param('id'), '見積');
    const body = await parseJson(c, UpdateQuotationSchema);
    const result = await services.quotations.update(id, body, c.get('actor'));
    return c.json(result);
  });

  routes.post('/:id/convert', async (c) => {
    const id = requireUuid(c.req.param('id'), '見積');
    const body = await parseJson(c, ConvertQuotationSchema);
    const result = await services.quotations.convertToSalesOrder(id, body, c.get('actor'));
    return c.json(result, 201);
  });

  return routes;
}
