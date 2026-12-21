import { api } from '../../../lib/apiClient';
import type { BillingAccount, Customer, CustomerAddress, CustomerAliasKind, CustomerInformationHistory, CustomerNameAlias, CustomerProfile, Doctor, DoctorInformationHistory, MedicalCorporation, OrderProductSearchResponse, Product, ProfileImage, ProfileImageType } from '../../../types/api';

export function getCustomers() {
  return api.get<{ items: Customer[] }>('/customers');
}

export function searchCustomers(search: string, limit = 20, signal?: AbortSignal) {
  const query = new URLSearchParams({ search, limit: String(limit) });
  return api.get<{ items: Array<Customer & { matchedAlias?: string | null }> }>(
    `/customers?${query.toString()}`,
    { signal },
  );
}

export function getCustomerAddresses(customerId: string, signal?: AbortSignal) {
  return api.get<{ items: CustomerAddress[] }>(`/customers/${customerId}/addresses`, { signal });
}

export function getCustomerHierarchy() {
  return api.get<{
    customers: Customer[];
    billingAccounts: BillingAccount[];
    addresses: CustomerAddress[];
  }>('/customer-hierarchy');
}

export function getProducts() {
  return api.get<{ items: Product[] }>('/products');
}

export function getBillingAccounts(search?: string) {
  const suffix = search ? `?search=${encodeURIComponent(search)}` : '';
  return api.get<{ items: BillingAccount[] }>(`/billing-accounts${suffix}`);
}

export function getBillingAccount(id: string) {
  return api.get<BillingAccount>(`/billing-accounts/${id}`);
}

export function createBillingAccount(input: Record<string, unknown>) {
  return api.post<BillingAccount>('/billing-accounts', input);
}

export function updateBillingAccount(id: string, input: Record<string, unknown>) {
  return api.patch<BillingAccount>(`/billing-accounts/${id}`, input);
}

export function getMedicalCorporations(search?: string) {
  const suffix = search ? `?search=${encodeURIComponent(search)}` : '';
  return api.get<{ items: MedicalCorporation[] }>(`/medical-corporations${suffix}`);
}

export function createMedicalCorporation(input: Record<string, unknown>) {
  return api.post<MedicalCorporation>('/medical-corporations', input);
}

export function updateMedicalCorporation(id: string, input: Record<string, unknown>) {
  return api.patch<MedicalCorporation>(`/medical-corporations/${id}`, input);
}

export function updateCustomerBillingAssignment(customerId: string, input: { billingAccountId: string; validFrom?: string; validTo?: string | null }) {
  return api.put(`/customers/${customerId}/billing-assignment`, input);
}

export function searchProducts(search: string, limit = 20, signal?: AbortSignal) {
  const query = new URLSearchParams({ search, limit: String(limit) });
  return api.get<{ items: Product[] }>(`/products?${query.toString()}`, { signal });
}

export const getCustomerProfile=(customerId:string)=>api.get<CustomerProfile>(`/customers/${customerId}/profile`);
export const getDoctor=(doctorId:string)=>api.get<Doctor>(`/doctors/${doctorId}`);

export type ImageUpload={title:string;fileName:string;mimeType:string;dataBase64:string};
export const addCustomerImage=(customerId:string,input:ImageUpload)=>
  api.post<ProfileImage>(`/customers/${customerId}/images`,input);
export const addDoctorImage=(doctorId:string,input:ImageUpload & {imageType:ProfileImageType})=>
  api.post<ProfileImage>(`/doctors/${doctorId}/images`,input);
export const createDoctor=(customerId:string,input:Record<string,unknown>)=>
  api.post<Doctor>(`/customers/${customerId}/doctors`,input);
export const createCustomerAlias=(customerId:string,alias:string,aliasKind:CustomerAliasKind)=>
  api.post<CustomerNameAlias>(`/customers/${customerId}/aliases`,{alias,aliasKind});

// ---- 顧客・配送先・入力履歴 ----
export const createCustomer=(input:Record<string,unknown>)=>api.post<Customer>('/customers',input);
export const updateCustomer=(customerId:string,input:Record<string,unknown>)=>
  api.patch<Customer>(`/customers/${customerId}`,input);
export const createCustomerAddress=(customerId:string,input:Record<string,unknown>)=>
  api.post<CustomerAddress>(`/customers/${customerId}/addresses`,input);
export const updateCustomerAddress=(customerId:string,addressId:string,input:Record<string,unknown>)=>
  api.patch<CustomerAddress>(`/customers/${customerId}/addresses/${addressId}`,input);
export const deleteCustomerAddress=(customerId:string,addressId:string)=>
  api.delete<void>(`/customers/${customerId}/addresses/${addressId}`);

export const getCustomerInformationHistories=(customerId:string,includeInactive=false)=>
  api.get<{items:CustomerInformationHistory[]}>(
    `/customers/${customerId}/information-histories?includeInactive=${includeInactive}`,
  );
export const createCustomerInformationHistory=(customerId:string,input:Record<string,unknown>)=>
  api.post<CustomerInformationHistory>(`/customers/${customerId}/information-histories`,input);
export const updateCustomerInformationHistory=(customerId:string,historyId:string,input:Record<string,unknown>)=>
  api.patch<CustomerInformationHistory>(`/customers/${customerId}/information-histories/${historyId}`,input);
export const deleteCustomerInformationHistory=(customerId:string,historyId:string)=>
  api.delete<void>(`/customers/${customerId}/information-histories/${historyId}`);

export const updateDoctor=(doctorId:string,input:Record<string,unknown>)=>
  api.patch<Doctor>(`/doctors/${doctorId}`,input);
export const getDoctorInformationHistories=(doctorId:string,includeInactive=false)=>
  api.get<{items:DoctorInformationHistory[]}>(
    `/doctors/${doctorId}/information-histories?includeInactive=${includeInactive}`,
  );
export const createDoctorInformationHistory=(doctorId:string,input:Record<string,unknown>)=>
  api.post<DoctorInformationHistory>(`/doctors/${doctorId}/information-histories`,input);
export const updateDoctorInformationHistory=(doctorId:string,historyId:string,input:Record<string,unknown>)=>
  api.patch<DoctorInformationHistory>(`/doctors/${doctorId}/information-histories/${historyId}`,input);
export const deleteDoctorInformationHistory=(doctorId:string,historyId:string)=>
  api.delete<void>(`/doctors/${doctorId}/information-histories/${historyId}`);

export function searchOrderProducts(
  params: { customerId:string; productName?:string; date?:string; limit?:number; offset?:number },
  signal?: AbortSignal,
) {
  const query = new URLSearchParams({ customerId: params.customerId });
  if (params.productName) query.set('productName', params.productName);
  if (params.date) query.set('date', params.date);
  query.set('limit', String(params.limit ?? 50));
  query.set('offset', String(params.offset ?? 0));
  return api.get<OrderProductSearchResponse>(`/order-products?${query.toString()}`, { signal });
}

export function resolvePrice(
  customerId: string,
  productId: string,
  date?: string,
  signal?: AbortSignal,
) {
  const query = new URLSearchParams({ customerId, productId });
  if (date) query.set('date', date);
  return api.get<{ unitPrice:number;listUnitPrice:number|null;discountRate:number|null;source:'customer_price'|'discount_rate'|'product_new_price'|'adjustment';targetDate:string }>(`/prices/resolve?${query.toString()}`, { signal });
}
