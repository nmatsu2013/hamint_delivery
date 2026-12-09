import { Hono } from 'hono';
import type { AppEnv } from './app-env.js';
import type { Services } from '../service/services.js';
import { parseJson, parseQuery, requireUuid } from './validation.js';
import { PriceResolveQuerySchema, ProductSearchQuerySchema } from './dto/query.schemas.js';
import { CreateCustomerAliasSchema, UpdateCustomerAliasSchema } from './dto/request.schemas.js';
import { requireRole } from './middleware/require-role.js';
import { z } from 'zod';

const NullableText = z.string().trim().max(4000).nullable().optional().default(null);
const CreateDoctorSchema = z.object({
  displayName:z.string().trim().min(1).max(100), displayNameKana:NullableText, department:NullableText,
  email:z.string().email().nullable().optional().default(null), tel:NullableText,
  birthDate:z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional().default(null),
  gender:z.enum(['male','female','other','undisclosed']).nullable().optional().default(null), address:NullableText,
  profile:NullableText, affiliations:NullableText, qualifications:NullableText, specialty:NullableText,
  treatmentStyle:NullableText, message:NullableText, employeeIdentifier:NullableText, employeeNumber:NullableText,
  status:z.string().trim().min(1).max(30).default('稼働中'),
});
const ImageSchema = z.object({
  title:z.string().trim().min(1).max(100), fileName:z.string().trim().min(1).max(255),
  mimeType:z.enum(['image/jpeg','image/png','image/webp']), dataBase64:z.string().min(1).max(7_500_000),
});
const DoctorImageSchema = ImageSchema.extend({imageType:z.enum(['profile','credential','document'])});

export function createMasterDataRoutes(services: Services): Hono<AppEnv> {
  const routes = new Hono<AppEnv>();

  routes.get('/customers', async (c) => {
    const search = c.req.query('search');
    const rawLimit = Number(c.req.query('limit') ?? 20);
    const limit = Number.isFinite(rawLimit) ? Math.trunc(rawLimit) : 20;
    return c.json({
      items: search
        ? await services.masterData.searchCustomers(search, limit)
        : await services.masterData.listCustomers(),
    });
  });
  routes.get('/customers/:id/aliases',async(c)=>{const id=requireUuid(c.req.param('id'),'顧客');return c.json({items:await services.masterData.listAliases(id)});});
  routes.post('/customers/:id/aliases',requireRole('admin','office'),async(c)=>{const id=requireUuid(c.req.param('id'),'顧客');const body=await parseJson(c,CreateCustomerAliasSchema);return c.json(await services.masterData.createAlias(id,body,c.get('actor')),201);});
  routes.patch('/customers/:id/aliases/:aliasId',requireRole('admin','office'),async(c)=>{const id=requireUuid(c.req.param('id'),'顧客');const aliasId=requireUuid(c.req.param('aliasId'),'名称パターン');const body=await parseJson(c,UpdateCustomerAliasSchema);return c.json(await services.masterData.updateAlias(id,aliasId,body,c.get('actor')));});

  routes.get('/customers/:id/addresses', async (c) => {
    const id = requireUuid(c.req.param('id'), '顧客');
    return c.json({ items: await services.masterData.listCustomerAddresses(id) });
  });

  routes.get('/customers/:id/profile', async(c)=>{
    const id=requireUuid(c.req.param('id'),'顧客');
    return c.json(await services.masterData.getCustomerProfile(id));
  });
  routes.post('/customers/:id/doctors',requireRole('admin','office'),async(c)=>{
    const id=requireUuid(c.req.param('id'),'顧客');
    const body=await parseJson(c,CreateDoctorSchema);
    return c.json(await services.masterData.createDoctor(id,body,c.get('actor')),201);
  });
  routes.post('/customers/:id/images',requireRole('admin','office'),async(c)=>{
    const id=requireUuid(c.req.param('id'),'顧客'); const body=await parseJson(c,ImageSchema);
    return c.json(await services.masterData.addCustomerImage(id,body,c.get('actor')),201);
  });
  routes.get('/doctors/:id',async(c)=>{
    const id=requireUuid(c.req.param('id'),'医師'); return c.json(await services.masterData.getDoctor(id));
  });
  routes.post('/doctors/:id/images',requireRole('admin','office'),async(c)=>{
    const id=requireUuid(c.req.param('id'),'医師'); const body=await parseJson(c,DoctorImageSchema);
    return c.json(await services.masterData.addDoctorImage(id,body,c.get('actor')),201);
  });

  routes.get('/products', async (c) => {
    const query = parseQuery(c, ProductSearchQuerySchema);
    if (!query.search) {
      return c.json({ items: await services.masterData.listProducts() });
    }
    return c.json({
      items: await services.masterData.searchProducts(query.search, query.limit ?? 20),
    });
  });

  routes.get('/prices/resolve', async (c) => {
    const query = parseQuery(c, PriceResolveQuerySchema);
    const result = await services.masterData.resolvePrice(
      query.customerId,
      query.productId,
      query.date,
    );
    return c.json(result);
  });

  return routes;
}
