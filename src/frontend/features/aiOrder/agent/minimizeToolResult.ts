import type {
  AiOrderDraft,
  AiOrderLineDraft,
  ObservedIds,
} from '../../../../shared/ai-order.types';
import type { Customer, CustomerAddress, Product } from '../../../types/api';

export interface MinimizedCustomer {
  id: string;
  customerCode: string;
  clinicName: string;
  region: string | null;
  matchedAlias: string | null;
}

export interface MinimizedAddress {
  id: string;
  shipToName: string;
  postalCode: string;
  address: string;
  isDefault: boolean;
}

export interface MinimizedProduct {
  id: string;
  productCode: string;
  productName: string;
  modelNo: string;
  specNote: string | null;
  packQty: number;
  unit: string;
  isActive: boolean;
}

export interface MinimizedPrice {
  unitPrice: number;
  listUnitPrice: number | null;
  discountRate: number | null;
  source: string;
  targetDate: string;
}

/**
 * AIへ返す顧客情報は許可フィールドだけに限定する。
 * メール、電話、ライセンス情報、備考、支払条件は含めない。
 */
export function minimizeCustomers(
  items: Array<Customer & { matchedAlias?: string | null }>,
): { items: MinimizedCustomer[] } {
  return {
    items: items.map((customer) => ({
      id: customer.id,
      customerCode: customer.customerCode,
      clinicName: customer.clinicName,
      region: customer.region ?? null,
      matchedAlias: customer.matchedAlias ?? null,
    })),
  };
}

export function minimizeAddresses(items: CustomerAddress[]): { items: MinimizedAddress[] } {
  return {
    items: items.map((address) => ({
      id: address.id,
      shipToName: address.shipToName,
      postalCode: address.postalCode,
      address: address.address,
      isDefault: address.isDefault,
    })),
  };
}

export function minimizeProducts(items: Product[]): { items: MinimizedProduct[] } {
  return {
    items: items.map((product) => ({
      id: product.id,
      productCode: product.productCode,
      productName: product.productName,
      modelNo: product.modelNo,
      specNote: product.specNote,
      packQty: product.packQty,
      unit: product.unit,
      isActive: product.isActive,
    })),
  };
}

export function minimizePrice(price: {
  unitPrice: number;
  listUnitPrice: number | null;
  discountRate: number | null;
  source: string;
  targetDate: string;
}): MinimizedPrice {
  return {
    unitPrice: price.unitPrice,
    listUnitPrice: price.listUnitPrice,
    discountRate: price.discountRate,
    source: price.source,
    targetDate: price.targetDate,
  };
}

export function mergeObservedIds(target: ObservedIds, addition: Partial<ObservedIds>): void {
  target.customerIds = merge(target.customerIds, addition.customerIds ?? []);
  target.addressIds = merge(target.addressIds, addition.addressIds ?? []);
  target.productIds = merge(target.productIds, addition.productIds ?? []);
}

/** 検索結果に実際に含まれたIDだけを観測済みとして扱う。 */
export function collectObservedIds(call: { name: string; [key: string]: unknown }, data: unknown): Partial<ObservedIds> {
  const ids = readItemIds(data);
  if (call.name === 'searchCustomers') return { customerIds: ids };
  if (call.name === 'getCustomerAddresses') return { addressIds: ids };
  if (call.name === 'searchProducts') return { productIds: ids };
  return {};
}

/**
 * AIが生成した下書きのIDが、当該セッションの検索結果に存在することを確認する。
 * 架空のUUIDは下書きへ反映しない。
 */
export function assertReferencedIdsWereObserved(
  draft: AiOrderDraft,
  observed: ObservedIds,
): void {
  // 再読み込み直後などフロント側に観測履歴が無い場合は、サーバー側の検証に委ねる。
  const hasObservations =
    observed.customerIds.length > 0 ||
    observed.addressIds.length > 0 ||
    observed.productIds.length > 0;
  if (!hasObservations) return;

  const missing: string[] = [];
  if (!observed.customerIds.includes(draft.customerId)) missing.push('顧客');
  if (!observed.addressIds.includes(draft.shipToId)) missing.push('配送先');
  const missingProducts = draft.lines.filter(
    (line: AiOrderLineDraft) => !observed.productIds.includes(line.productId),
  );
  if (missingProducts.length > 0) missing.push('商品');
  if (missing.length > 0) {
    throw new Error(
      `AIが検索結果に存在しない${[...new Set(missing)].join('・')}IDを受注内容に使用しました。`,
    );
  }
}

function merge(existing: string[], next: string[]): string[] {
  return [...new Set([...existing, ...next])];
}

function readItemIds(data: unknown): string[] {
  if (data === null || typeof data !== 'object') return [];
  const items = (data as { items?: unknown }).items;
  if (!Array.isArray(items)) return [];
  return items
    .map((item) => (item !== null && typeof item === 'object' ? (item as { id?: unknown }).id : null))
    .filter((id): id is string => typeof id === 'string' && id.length > 0);
}
