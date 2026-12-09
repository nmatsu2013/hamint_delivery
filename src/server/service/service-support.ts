import { NotFoundError, ValidationError } from '../domain/errors/domain.error.js';
import { areAllLinesAtLeast, deriveSalesOrderStatus } from '../domain/entities/status-mapper.js';
import type { OptionListKey } from '../domain/entities/option.entity.js';
import {
  INVOICE_STATUS,
  SALES_ORDER_LINE_STATUS,
  SALES_ORDER_STATUS,
  type SalesOrderLineStatus,
} from '../domain/entities/status.js';
import type { RepositoryContext } from '../domain/repositories/unit-of-work.interface.js';

export function ensureFound<T>(value: T | null | undefined, entity: string, id: string): T {
  if (value === null || value === undefined) {
    throw new NotFoundError(entity, id);
  }
  return value;
}

export function ensurePositiveInteger(value: number, label: string): void {
  if (!Number.isInteger(value) || value <= 0) {
    throw new ValidationError(`${label}は1以上の整数である必要があります`, { value });
  }
}

export function ensureNonNegativeInteger(value: number, label: string): void {
  if (!Number.isInteger(value) || value < 0) {
    throw new ValidationError(`${label}は0以上の整数である必要があります`, { value });
  }
}

/** 明細状態から親受注の状態を再計算して保存する。 */
export async function syncSalesOrderStatus(
  repos: RepositoryContext,
  salesOrderId: string,
  actorId?: string,
): Promise<string> {
  const lines = await repos.salesOrders.findLinesByOrderId(salesOrderId);
  const status = deriveSalesOrderStatus(lines.map((line) => line.lineStatus));
  await repos.salesOrders.updateStatus(salesOrderId, status, actorId);
  return status;
}

/**
 * 選択肢の値を正規化して検証する。
 * - undefined → undefined（更新しない）
 * - null / '' / '-' → null（未設定にする）
 * - それ以外 → option_values に無ければ ValidationError
 */
export async function normalizeOptionValue(
  repos: RepositoryContext,
  listKey: OptionListKey,
  value: string | null | undefined,
  label: string,
): Promise<string | null | undefined> {
  if (value === undefined) return undefined;
  const trimmed = value?.trim() ?? '';
  if (trimmed === '' || trimmed === '-') return null;
  if (!(await repos.options.exists(listKey, trimmed))) {
    throw new ValidationError(`${label}の値が選択肢にありません: ${trimmed}`, { listKey, value: trimmed });
  }
  return trimmed;
}

/** 自由入力の文字列を正規化する。undefined は変更なし、空文字・「-」は null。 */
export function normalizeText(value: string | null | undefined): string | null | undefined {
  if (value === undefined) return undefined;
  const trimmed = value?.trim() ?? '';
  if (trimmed === '' || trimmed === '-') return null;
  return trimmed;
}

/** 日付（YYYY-MM-DD）が指定されていれば形式を検証する。 */
export function ensureOptionalDate(value: string | null | undefined, label: string): void {
  if (value === undefined || value === null) return;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new ValidationError(`${label}の形式が不正です`, { value });
  }
  const date = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    throw new ValidationError(`${label}の形式が不正です`, { value });
  }
}

/**
 * 受注明細の状態をまとめて進め、関係する受注の状態を再計算する。
 * 取消済みの明細・既に指定の状態以上の明細は変更しない。
 */
export async function updateSalesOrderLinesStatus(
  repos: RepositoryContext,
  salesOrderLineIds: readonly string[],
  status: SalesOrderLineStatus,
  actorId?: string,
): Promise<string[]> {
  const uniqueIds = [...new Set(salesOrderLineIds)];
  if (uniqueIds.length === 0) {
    return [];
  }
  const lines = await repos.salesOrders.findLinesByIds(uniqueIds);
  for (const line of lines) {
    // 取消済みの明細と、既に指定の状態以上に進んでいる明細は変更しない（後戻りさせない）。
    if (
      line.lineStatus === SALES_ORDER_LINE_STATUS.CANCELLED ||
      areAllLinesAtLeast([line.lineStatus], status)
    ) {
      continue;
    }
    await repos.salesOrders.updateLineStatus(line.id, status, actorId);
  }
  const orderIds = await repos.salesOrders.findOrderIdsByLineIds(uniqueIds);
  for (const orderId of new Set(orderIds)) {
    await syncSalesOrderStatus(repos, orderId, actorId);
  }
  return [...new Set(orderIds)];
}

/**
 * 受注を「完了」にしてよければ完了にする。
 * 条件：受注にひもづく請求がすべて「入金済」、かつ 取消以外の明細がすべて「出荷済」以上。
 * 戻り値：完了にしたら true
 */
export async function completeOrderIfPaidAndDelivered(
  repos: RepositoryContext,
  salesOrderId: string,
  actorId?: string,
): Promise<boolean> {
  const invoices = await repos.invoices.findBySalesOrderId(salesOrderId);
  if (invoices.length === 0 || !invoices.every((invoice) => invoice.status === INVOICE_STATUS.PAID)) {
    return false;
  }
  const lines = await repos.salesOrders.findLinesByOrderId(salesOrderId);
  const statuses = lines.map((line) => line.lineStatus);
  if (!areAllLinesAtLeast(statuses, SALES_ORDER_LINE_STATUS.SHIPPED)) {
    return false;
  }
  if (areAllLinesAtLeast(statuses, SALES_ORDER_LINE_STATUS.COMPLETED)) {
    // 既に完了済み
    return false;
  }
  for (const line of lines) {
    if (
      line.lineStatus === SALES_ORDER_LINE_STATUS.CANCELLED ||
      line.lineStatus === SALES_ORDER_LINE_STATUS.COMPLETED
    ) {
      continue;
    }
    await repos.salesOrders.updateLineStatus(line.id, SALES_ORDER_LINE_STATUS.COMPLETED, actorId);
  }
  await repos.salesOrders.updateStatus(salesOrderId, SALES_ORDER_STATUS.COMPLETED, actorId);
  return true;
}
