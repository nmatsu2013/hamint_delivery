import { Hono } from 'hono';
import type { AppEnv } from './app-env.js';
import type { Services } from '../service/services.js';
import { parseJson, parseQuery, requireUuid } from './validation.js';
import { DeliveryScheduleQuerySchema, ShipmentListQuerySchema } from './dto/query.schemas.js';
import {
  CreateDirectShipmentSchema,
  CreateDomesticShipmentSchema,
  CreateInternationalShipmentSchema,
  MarkDeliveredSchema,
  CorrectDeliveredDateSchema,
  UpdateShipmentSchema,
} from './dto/request.schemas.js';

export function createShipmentRoutes(services: Services): Hono<AppEnv> {
  const routes = new Hono<AppEnv>();

  routes.get('/', async (c) => {
    const query = parseQuery(c, ShipmentListQuerySchema);
    const result = await services.shipments.list(query);
    return c.json(result);
  });

  routes.get('/schedule', async (c) => {
    const query = parseQuery(c, DeliveryScheduleQuerySchema);
    const result = await services.shipments.listSchedule(query);
    return c.json(result);
  });

  routes.get('/:id', async (c) => {
    const id = requireUuid(c.req.param('id'), '配送');
    const result = await services.shipments.getDetail(id);
    return c.json(result);
  });

  routes.post('/international', async (c) => {
    const body = await parseJson(c, CreateInternationalShipmentSchema);
    const result = await services.shipments.registerInternationalDeparture(
      body,
      c.get('actor'),
    );
    return c.json(result, 201);
  });

  routes.post('/domestic', async (c) => {
    const body = await parseJson(c, CreateDomesticShipmentSchema);
    const result = await services.shipments.shipDomesticOrder(body, c.get('actor'));
    return c.json(result, 201);
  });

  routes.post('/direct', async (c) => {
    const body = await parseJson(c, CreateDirectShipmentSchema);
    const result = await services.shipments.registerDirectShipment(body, c.get('actor'));
    return c.json(result, 201);
  });

  routes.patch('/:id', async (c) => {
    const id = requireUuid(c.req.param('id'), '配送');
    const body = await parseJson(c, UpdateShipmentSchema);
    const result = await services.shipments.updateShipment(id, body, c.get('actor'));
    return c.json(result);
  });

  routes.patch('/:id/delivered', async (c) => {
    const id = requireUuid(c.req.param('id'), '配送');
    const body = await parseJson(c, MarkDeliveredSchema);
    const result = await services.shipments.markDelivered(id, body.deliveredDate, c.get('actor'));
    return c.json(result);
  });

  routes.patch('/:id/delivered-date', async (c) => {
    const id = requireUuid(c.req.param('id'), '配送');
    const body = await parseJson(c, CorrectDeliveredDateSchema);
    return c.json(await services.shipments.correctDeliveredDate(id, body, c.get('actor')));
  });

  return routes;
}
