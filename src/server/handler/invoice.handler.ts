import { Hono } from 'hono';
import type { AppEnv } from './app-env.js';
import type { Services } from '../service/services.js';
import { parseJson, parseQuery, requireUuid } from './validation.js';
import { InvoiceListQuerySchema } from './dto/query.schemas.js';
import {
  CreateInvoiceSchema,
  PreviewInvoiceSchema,
  CreateMonthlyInvoiceSchema,
  RecordPaymentSchema,
  UpdatePaymentSchema,
  CancelPaymentSchema,
  UpdateInvoiceSendingSchema,
  UpdatePaymentStatusSchema,
  AddInvoiceSendHistorySchema,
  CreateInvoiceDocumentSchema,
} from './dto/request.schemas.js';

export function createInvoiceRoutes(services: Services): Hono<AppEnv> {
  const routes = new Hono<AppEnv>();

  routes.get('/', async (c) => {
    const query = parseQuery(c, InvoiceListQuerySchema);
    const result = await services.billing.list({
      ...query,
      unsent: query.unsent === undefined ? undefined : query.unsent === 'true',
    });
    return c.json(result);
  });

  routes.post('/preview', async (c) => {
    const body = await parseJson(c, PreviewInvoiceSchema);
    return c.json(await services.billing.previewInvoice(body));
  });

  routes.get('/:id', async (c) => {
    const id = requireUuid(c.req.param('id'), '請求');
    const result = await services.billing.getDetail(id);
    return c.json(result);
  });

  routes.post('/', async (c) => {
    const body = await parseJson(c, CreateInvoiceSchema);
    const result = await services.billing.createInvoice(body, c.get('actor'));
    return c.json(result, 201);
  });

  routes.post('/monthly', async (c) => {
    const body = await parseJson(c, CreateMonthlyInvoiceSchema);
    const result = await services.billing.createMonthlyInvoice(body, c.get('actor'));
    return c.json(result, 201);
  });

  routes.patch('/:id/sending', async (c) => {
    const id = requireUuid(c.req.param('id'), '請求');
    const body = await parseJson(c, UpdateInvoiceSendingSchema);
    const result = await services.billing.updateSending(id, body, c.get('actor'));
    return c.json(result);
  });

  routes.post('/:id/payments', async (c) => {
    const id = requireUuid(c.req.param('id'), '請求');
    const body = await parseJson(c, RecordPaymentSchema);
    const result = await services.billing.recordPayment(
      { ...body, invoiceId: id },
      c.get('actor'),
    );
    return c.json(result, 201);
  });

  routes.patch('/:id/payments/:paymentId', async (c) => {
    const id = requireUuid(c.req.param('id'), '請求');
    const paymentId = requireUuid(c.req.param('paymentId'), '入金');
    const body = await parseJson(c, UpdatePaymentSchema);
    return c.json(await services.billing.updatePayment(id, paymentId, body, c.get('actor')));
  });

  routes.post('/:id/payments/:paymentId/cancel', async (c) => {
    const id = requireUuid(c.req.param('id'), '請求');
    const paymentId = requireUuid(c.req.param('paymentId'), '入金');
    const body = await parseJson(c, CancelPaymentSchema);
    return c.json(await services.billing.cancelPayment(id, paymentId, body.reason, c.get('actor')));
  });

  routes.get('/:id/payment-status-history', async (c) => {
    const id = requireUuid(c.req.param('id'), '請求');
    return c.json(await services.billing.getPaymentStatusHistory(id));
  });

  routes.get('/:id/amount-history', async (c) => {
    const id = requireUuid(c.req.param('id'), '請求');
    return c.json(await services.billing.getAmountHistory(id));
  });

  routes.patch('/:id/payment-status', async (c) => {
    const id = requireUuid(c.req.param('id'), '請求');
    const body = await parseJson(c, UpdatePaymentStatusSchema);
    return c.json(await services.billing.updatePaymentStatus(id, body, c.get('actor')));
  });

  // ---- 請求書帳票と送付履歴（GAP-06） ----
  routes.post('/:id/documents', async (c) => {
    const id = requireUuid(c.req.param('id'), '請求');
    const body = await parseJson(c, CreateInvoiceDocumentSchema);
    return c.json(await services.billing.generateDocument(id, c.get('actor'), body.note), 201);
  });

  routes.get('/:id/documents', async (c) => {
    const id = requireUuid(c.req.param('id'), '請求');
    return c.json({ items: await services.billing.listDocuments(id) });
  });

  routes.get('/:id/documents/:documentId', async (c) => {
    const id = requireUuid(c.req.param('id'), '請求');
    const documentId = requireUuid(c.req.param('documentId'), '請求書帳票');
    return c.json(await services.billing.getDocument(id, documentId));
  });

  routes.post('/:id/send-history', async (c) => {
    const id = requireUuid(c.req.param('id'), '請求');
    const body = await parseJson(c, AddInvoiceSendHistorySchema);
    return c.json(await services.billing.addSendHistory(id, body, c.get('actor')), 201);
  });

  routes.get('/:id/send-history', async (c) => {
    const id = requireUuid(c.req.param('id'), '請求');
    return c.json({ items: await services.billing.listSendHistory(id) });
  });

  routes.delete('/:id', async (c) => {
    const id = requireUuid(c.req.param('id'), '請求');
    await services.billing.deleteInvoice(id, c.get('actor'));
    return c.body(null, 204);
  });

  return routes;
}
