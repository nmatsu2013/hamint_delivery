import { api } from '../../../lib/apiClient';
import type { Customer, CustomerAddress, CustomerAliasKind, CustomerNameAlias, CustomerProfile, Doctor, Product, ProfileImage, ProfileImageType } from '../../../types/api';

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

export function getProducts() {
  return api.get<{ items: Product[] }>('/products');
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

export function resolvePrice(
  customerId: string,
  productId: string,
  date?: string,
  signal?: AbortSignal,
) {
  const query = new URLSearchParams({ customerId, productId });
  if (date) query.set('date', date);
  return api.get<{ unitPrice:number;listUnitPrice:number|null;discountRate:number|null;source:'customer_price'|'discount_rate'|'standard';targetDate:string }>(`/prices/resolve?${query.toString()}`, { signal });
}
