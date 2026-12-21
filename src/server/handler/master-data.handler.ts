import { Hono } from 'hono';
import type { AppEnv } from './app-env.js';
import type { Services } from '../service/services.js';
import { parseJson, parseQuery, requireUuid } from './validation.js';
import { PriceResolveQuerySchema, ProductSearchQuerySchema, OrderProductSearchQuerySchema } from './dto/query.schemas.js';
import {
  CreateCustomerAliasSchema,
  UpdateCustomerAliasSchema,
  CreateCustomerSchema,
  UpdateCustomerSchema,
  CreateCustomerAddressSchema,
  CustomerHistorySchema,
  UpdateDoctorSchema,
  DoctorHistorySchema,
  CustomerBillingAssignmentSchema,
  CreateBillingAccountSchema,
  UpdateBillingAccountSchema,
  CreateMedicalCorporationSchema,
  UpdateMedicalCorporationSchema,
} from './dto/request.schemas.js';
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
  medicalLicenseNo:NullableText,
  status:z.string().trim().min(1).max(30).default('稼働中'),
  effectiveFrom:z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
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
  routes.get('/customer-hierarchy', async (c) => {
    return c.json(await services.masterData.getCustomerHierarchy());
  });
  routes.get('/customers/:id/aliases',async(c)=>{const id=requireUuid(c.req.param('id'),'顧客');return c.json({items:await services.masterData.listAliases(id)});});

  // ---- 請求先・医療法人（GAP-01） ----
  routes.get('/billing-accounts', async (c) => {
    const search = c.req.query('search');
    return c.json({ items: await services.masterData.listBillingAccounts(search) });
  });
  routes.post('/billing-accounts', requireRole('admin', 'office'), async (c) => {
    const body = await parseJson(c, CreateBillingAccountSchema);
    return c.json(await services.masterData.createBillingAccount(body, c.get('actor')), 201);
  });
  routes.get('/billing-accounts/:id', async (c) => {
    const id = requireUuid(c.req.param('id'), '請求先');
    return c.json(await services.masterData.getBillingAccountDetail(id));
  });
  routes.patch('/billing-accounts/:id', requireRole('admin', 'office'), async (c) => {
    const id = requireUuid(c.req.param('id'), '請求先');
    const body = await parseJson(c, UpdateBillingAccountSchema);
    return c.json(await services.masterData.updateBillingAccount(id, body, c.get('actor')));
  });
  routes.get('/medical-corporations', async (c) => {
    const search = c.req.query('search');
    return c.json({ items: await services.masterData.listMedicalCorporations(search) });
  });
  routes.post('/medical-corporations', requireRole('admin', 'office'), async (c) => {
    const body = await parseJson(c, CreateMedicalCorporationSchema);
    return c.json(await services.masterData.createMedicalCorporation(body, c.get('actor')), 201);
  });
  routes.patch('/medical-corporations/:id', requireRole('admin', 'office'), async (c) => {
    const id = requireUuid(c.req.param('id'), '医療法人');
    const body = await parseJson(c, UpdateMedicalCorporationSchema);
    return c.json(await services.masterData.updateMedicalCorporation(id, body, c.get('actor')));
  });
  routes.put('/customers/:id/billing-assignment', requireRole('admin', 'office'), async (c) => {
    const id = requireUuid(c.req.param('id'), '顧客');
    const body = await parseJson(c, CustomerBillingAssignmentSchema);
    return c.json(await services.masterData.updateCustomerBillingAssignment(id, body, c.get('actor')));
  });
  routes.post('/customers',requireRole('admin','office'),async(c)=>{
    const body=await parseJson(c,CreateCustomerSchema);
    return c.json(await services.masterData.createCustomer(body,c.get('actor')),201);
  });
  routes.patch('/customers/:id',requireRole('admin','office'),async(c)=>{
    const id=requireUuid(c.req.param('id'),'顧客');
    const body=await parseJson(c,UpdateCustomerSchema);
    return c.json(await services.masterData.updateCustomer(id,body,c.get('actor')));
  });
  routes.post('/customers/:id/addresses',requireRole('admin','office'),async(c)=>{
    const id=requireUuid(c.req.param('id'),'顧客');
    const body=await parseJson(c,CreateCustomerAddressSchema);
    return c.json(await services.masterData.addCustomerAddress(id,body,c.get('actor')),201);
  });
  routes.patch('/customers/:id/addresses/:addressId',requireRole('admin','office'),async(c)=>{
    const id=requireUuid(c.req.param('id'),'顧客');
    const addressId=requireUuid(c.req.param('addressId'),'配送先');
    const body=await parseJson(c,CreateCustomerAddressSchema);
    return c.json(await services.masterData.updateCustomerAddress(id,addressId,body,c.get('actor')));
  });
  routes.delete('/customers/:id/addresses/:addressId',requireRole('admin','office'),async(c)=>{
    const id=requireUuid(c.req.param('id'),'顧客');
    const addressId=requireUuid(c.req.param('addressId'),'配送先');
    await services.masterData.deleteCustomerAddress(id,addressId,c.get('actor'));
    return c.body(null,204);
  });
  routes.get('/customers/:id/information-histories',async(c)=>{
    const id=requireUuid(c.req.param('id'),'顧客');
    const includeInactive=c.req.query('includeInactive')==='true';
    return c.json({items:await services.masterData.listCustomerInformationHistories(id,includeInactive)});
  });
  routes.post('/customers/:id/information-histories',requireRole('admin','office'),async(c)=>{
    const id=requireUuid(c.req.param('id'),'顧客');
    const body=await parseJson(c,CustomerHistorySchema);
    return c.json(await services.masterData.createCustomerInformationHistory(id,body,c.get('actor')),201);
  });
  routes.patch('/customers/:id/information-histories/:historyId',requireRole('admin','office'),async(c)=>{
    const id=requireUuid(c.req.param('id'),'顧客');
    const historyId=requireUuid(c.req.param('historyId'),'履歴');
    const body=await parseJson(c,CustomerHistorySchema);
    return c.json(await services.masterData.updateCustomerInformationHistory(id,historyId,body,c.get('actor')));
  });
  routes.delete('/customers/:id/information-histories/:historyId',requireRole('admin','office'),async(c)=>{
    const id=requireUuid(c.req.param('id'),'顧客');
    const historyId=requireUuid(c.req.param('historyId'),'履歴');
    await services.masterData.deleteCustomerInformationHistory(id,historyId,c.get('actor'));
    return c.body(null,204);
  });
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
  routes.patch('/doctors/:id',requireRole('admin','office'),async(c)=>{
    const id=requireUuid(c.req.param('id'),'医師');
    const body=await parseJson(c,UpdateDoctorSchema);
    return c.json(await services.masterData.updateDoctor(id,body,c.get('actor')));
  });
  routes.get('/doctors/:id/information-histories',async(c)=>{
    const id=requireUuid(c.req.param('id'),'医師');
    const includeInactive=c.req.query('includeInactive')==='true';
    return c.json({items:await services.masterData.listDoctorInformationHistories(id,includeInactive)});
  });
  routes.post('/doctors/:id/information-histories',requireRole('admin','office'),async(c)=>{
    const id=requireUuid(c.req.param('id'),'医師');
    const body=await parseJson(c,DoctorHistorySchema);
    return c.json(await services.masterData.createDoctorInformationHistory(id,body,c.get('actor')),201);
  });
  routes.patch('/doctors/:id/information-histories/:historyId',requireRole('admin','office'),async(c)=>{
    const id=requireUuid(c.req.param('id'),'医師');
    const historyId=requireUuid(c.req.param('historyId'),'履歴');
    const body=await parseJson(c,DoctorHistorySchema);
    return c.json(await services.masterData.updateDoctorInformationHistory(id,historyId,body,c.get('actor')));
  });
  routes.delete('/doctors/:id/information-histories/:historyId',requireRole('admin','office'),async(c)=>{
    const id=requireUuid(c.req.param('id'),'医師');
    const historyId=requireUuid(c.req.param('historyId'),'履歴');
    await services.masterData.deleteDoctorInformationHistory(id,historyId,c.get('actor'));
    return c.body(null,204);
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

  routes.get('/order-products', async (c) => {
    const query = parseQuery(c, OrderProductSearchQuerySchema);
    return c.json(await services.masterData.searchOrderProducts(query));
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
