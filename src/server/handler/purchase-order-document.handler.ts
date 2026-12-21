import { Hono } from 'hono';
import { z } from 'zod';
import type { AppEnv } from './app-env.js';
import type { Services } from '../service/services.js';
import { parseJson, parseQuery, requireUuid } from './validation.js';

const dateString = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'YYYY-MM-DD形式で入力してください');
const optionalDate = dateString.nullable().optional();
const optionalText = z.string().max(2000).nullable().optional();

const SavePurchaseOrderDocumentSchema = z.object({
  status: z.enum(['下書き', '確定']),
  sourcePurchaseOrderNo: z.string().trim().min(1).max(100).nullable().optional(),
  orderDate: dateString,
  shippingDate: optionalDate,
  reservationDate: optionalDate,
  currency: z.string().regex(/^[A-Z]{3}$/, '通貨は3文字の英大文字で入力してください'),
  supplierName: z.string().trim().min(1, '宛先を入力してください').max(300),
  supplierContact: optionalText,
  supplierTel: optionalText,
  recipientCompany: optionalText,
  recipientName: optionalText,
  recipientAddress: optionalText,
  recipientTel: optionalText,
  issuerName: z.string().trim().min(1, '発行元を入力してください').max(300),
  issuerContact: optionalText,
  issuerTel: optionalText,
  introduction: z.string().trim().min(1).max(2000),
  note: optionalText,
  lines: z.array(z.object({
    productName: z.string().trim().min(1, '品名を入力してください').max(500),
    productCode: optionalText,
    quantity: z.number().positive('数量は0より大きい値を入力してください'),
    unitPrice: z.number().min(0, '単価は0以上で入力してください'),
    lineNote: optionalText,
  })).min(1, '明細を1件以上入力してください').max(15, '明細は15件までです'),
});

const ListQuerySchema = z.object({
  search: z.string().optional(),
  status: z.enum(['下書き', '確定']).optional(),
  customerId: z.string().uuid().optional(),
  limit: z.coerce.number().int().positive().max(200).optional(),
  offset: z.coerce.number().int().min(0).optional(),
});

const UpdateStatusSchema = z.object({ status: z.enum(['下書き', '確定']) }).strict();

export function createPurchaseOrderDocumentRoutes(services: Services): Hono<AppEnv> {
  const routes = new Hono<AppEnv>();
  routes.get('/', async (c) => c.json(await services.purchaseOrderDocuments.list(parseQuery(c, ListQuerySchema))));
  routes.get('/source/:purchaseOrderNo', async (c) => c.json(await services.purchaseOrderDocuments.getSource(c.req.param('purchaseOrderNo'))));
  routes.patch('/:id/status', async (c) => c.json(await services.purchaseOrderDocuments.setStatus(
    requireUuid(c.req.param('id'), '発注書'),
    (await parseJson(c, UpdateStatusSchema)).status,
    c.get('actor'),
  )));
  routes.get('/:id', async (c) => c.json(await services.purchaseOrderDocuments.get(requireUuid(c.req.param('id'), '発注書'))));
  routes.post('/', async (c) => c.json(await services.purchaseOrderDocuments.create(await parseJson(c, SavePurchaseOrderDocumentSchema), c.get('actor')), 201));
  routes.patch('/:id', async (c) => c.json(await services.purchaseOrderDocuments.update(requireUuid(c.req.param('id'), '発注書'), await parseJson(c, SavePurchaseOrderDocumentSchema), c.get('actor'))));
  return routes;
}
