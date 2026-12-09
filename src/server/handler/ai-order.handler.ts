import { Hono } from 'hono';
import type { AiOrderService } from '../service/ai-order.service.js';
import type { AppEnv } from './app-env.js';
import { parseJson, requireUuid } from './validation.js';
import {
  AgentNextRequestSchema,
  AiOrderCancelRequestSchema,
  AiOrderCompleteRequestSchema,
  AiOrderResultsRequestSchema,
} from './dto/ai-order.schemas.js';

/**
 * AI受注Gateway。
 * 業務Service/Repositoryは呼び出さず、DeepSeekとの通信とセッション管理だけを行う。
 */
export function createAiOrderRoutes(aiOrder: AiOrderService): Hono<AppEnv> {
  const routes = new Hono<AppEnv>();

  routes.post('/next', async (c) => {
    const body = await parseJson(c, AgentNextRequestSchema);
    const result = await aiOrder.next(c.get('actor'), body);
    return c.json(result);
  });

  routes.post('/results', async (c) => {
    const body = await parseJson(c, AiOrderResultsRequestSchema);
    const result = await aiOrder.recordResults(c.get('actor'), body);
    return c.json(result);
  });

  routes.get('/sessions/:id', async (c) => {
    const id = requireUuid(c.req.param('id'), 'AIセッション');
    const result = await aiOrder.getSession(c.get('actor'), id);
    return c.json(result);
  });

  routes.post('/complete', async (c) => {
    const body = await parseJson(c, AiOrderCompleteRequestSchema);
    const result = await aiOrder.complete(c.get('actor'), body);
    return c.json(result);
  });

  routes.post('/cancel', async (c) => {
    const body = await parseJson(c, AiOrderCancelRequestSchema);
    const result = await aiOrder.cancel(c.get('actor'), body.sessionId);
    return c.json(result);
  });

  return routes;
}
