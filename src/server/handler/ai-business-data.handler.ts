import { Hono } from 'hono';
import { z } from 'zod';
import type { AiBusinessDataService } from '../service/ai-business-data.service.js';
import type { AppEnv } from './app-env.js';
import { parseJson } from './validation.js';

const QuerySchema = z.object({
  sql: z.string().trim().min(1).max(8000),
  params: z.array(z.union([z.string().max(2000), z.number(), z.boolean(), z.null()])).max(50).optional(),
}).strict();

export function createAiBusinessDataRoutes(service: AiBusinessDataService): Hono<AppEnv> {
  const routes = new Hono<AppEnv>();
  routes.get('/schema', async (c) => c.json(await service.inspectSchema(c.req.query('table'))));
  routes.post('/query', async (c) => c.json(await service.query(await parseJson(c, QuerySchema))));
  return routes;
}
