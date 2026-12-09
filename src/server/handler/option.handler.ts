import { Hono } from 'hono';
import type { AppEnv } from './app-env.js';
import type { Services } from '../service/services.js';
import { parseJson, parseQuery, requireUuid } from './validation.js';
import { OptionListQuerySchema } from './dto/query.schemas.js';
import { CreateOptionSchema, UpdateOptionSchema } from './dto/request.schemas.js';
import { requireRole } from './middleware/require-role.js';

export function createOptionRoutes(services: Services): Hono<AppEnv> {
  const routes = new Hono<AppEnv>();

  routes.get('/', async (c) => {
    const query = parseQuery(c, OptionListQuerySchema);
    const result = await services.options.list(query.listKey);
    return c.json(result);
  });
  routes.post('/', requireRole('admin','office'), async (c) => {
    const body = await parseJson(c, CreateOptionSchema);
    return c.json(await services.options.create(body, c.get('actor')), 201);
  });
  routes.patch('/:id', requireRole('admin','office'), async (c) => {
    const id = requireUuid(c.req.param('id'), '選択肢');
    const body = await parseJson(c, UpdateOptionSchema);
    return c.json(await services.options.update(id, body, c.get('actor')));
  });

  return routes;
}
