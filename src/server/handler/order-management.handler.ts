import { Hono } from 'hono';
import type { AppEnv } from './app-env.js';
import type { Services } from '../service/services.js';
import { parseQuery } from './validation.js';
import { OrderManagementQuerySchema } from './dto/query.schemas.js';

export function createOrderManagementRoutes(services: Services): Hono<AppEnv> {
  const routes = new Hono<AppEnv>();

  routes.get('/', async (c) => {
    const query = parseQuery(c, OrderManagementQuerySchema);
    const result = await services.orderManagement.list(query);
    return c.json(result);
  });

  return routes;
}
