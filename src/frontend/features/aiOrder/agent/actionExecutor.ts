import type { AiOrderDraft, AiPurchaseOrderDocumentDraft, ObservedIds, PendingQuestion, ToolCall, ToolResult } from '../../../../shared/ai-order.types';
import { getCustomerAddresses, resolvePrice, searchCustomers, searchProducts } from '../../master/api/masterApi';
import { getPurchaseOrderDocumentSource } from '../../purchaseOrderDocuments/api/purchaseOrderDocumentsApi';
import { getPurchaseOrderByNo } from '../../purchaseOrders/api/purchaseOrdersApi';

export interface ToolExecution {
  result: ToolResult;
  observed: Partial<ObservedIds>;
  stop?: { draft?: AiOrderDraft; purchaseDocumentDraft?: AiPurchaseOrderDocumentDraft; question?: PendingQuestion };
}

/**
 * AIは検索語の構造化まで。DB照合はこの固定処理内で完結し、取得結果をAIへ返さない。
 */
export async function executeToolCall(
  call: ToolCall,
  _observed: ObservedIds,
  signal?: AbortSignal,
): Promise<ToolExecution> {
  switch (call.name) {
    case 'prepareOrderDraft':
      return prepareOrderDraft(call, signal);
    case 'preparePurchaseOrderDocumentDraft':
      return preparePurchaseOrderDocumentDraft(call, signal);
    case 'askUser':
      return {
        result: { toolCallId: call.id, ok: true, data: { awaitingInput: true } },
        observed: {},
        stop: { question: { question: call.args.question, choices: call.args.choices } },
      };
  }
}

async function preparePurchaseOrderDocumentDraft(
  call: Extract<ToolCall, { name: 'preparePurchaseOrderDocumentDraft' }>,
  signal?: AbortSignal,
): Promise<ToolExecution> {
  try {
    const purchaseOrder = await withRetry(() => getPurchaseOrderByNo(call.args.purchaseOrderNo));
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    const source = await getPurchaseOrderDocumentSource(purchaseOrder.poNo).catch(() => null);
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    const activeLines = purchaseOrder.lines.filter((line) => line.isActive);
    if (activeLines.length === 0) {
      return localMatchError(call.id, `発注番号「${call.args.purchaseOrderNo}」には反映できる明細がありません。`);
    }
    const draft: AiPurchaseOrderDocumentDraft = {
      sourcePurchaseOrderNo: purchaseOrder.poNo,
      supplierName: purchaseOrder.supplierName ?? '',
      orderDate: purchaseOrder.orderedDate,
      shippingDate: purchaseOrder.scheduledShipDate ?? purchaseOrder.promisedDate,
      currency: purchaseOrder.currency,
      recipientCompany: source?.recipientCompany,
      recipientName: source?.recipientName,
      recipientAddress: source?.recipientAddress,
      recipientTel: source?.recipientTel,
      note: purchaseOrder.note,
      lines: activeLines.map((line) => ({
        productName: line.productName ?? line.productCode ?? line.modelNo ?? '商品名未登録',
        productCode: line.productCode ?? null,
        quantity: line.quantity,
        unitPrice: line.unitCost ?? 0,
        lineNote: line.modelNo ?? null,
      })),
    };
    return {
      result: { toolCallId: call.id, ok: true, data: { applied: true } },
      observed: {},
      stop: { purchaseDocumentDraft: draft },
    };
  } catch (error) {
    if (isAbortError(error)) throw error;
    return localMatchError(
      call.id,
      `発注番号「${call.args.purchaseOrderNo}」が見つかりません。発注画面で番号を確認して、もう一度入力してください。`,
    );
  }
}

async function prepareOrderDraft(
  call: Extract<ToolCall, { name: 'prepareOrderDraft' }>,
  signal?: AbortSignal,
): Promise<ToolExecution> {
  try {
    const customerResponse = await withRetry(() => searchCustomers(call.args.customerKeyword, 20, signal));
    const customer = selectUnique(customerResponse.items, call.args.customerKeyword, (item) => [
      item.customerCode,
      item.clinicName,
      item.matchedAlias ?? '',
    ]);
    if (!customer) return localMatchError(call.id, '顧客を1件に特定できません。通常の顧客検索で確認し、より正確な顧客名またはコードを入力してください。');

    const addressResponse = await withRetry(() => getCustomerAddresses(customer.id, signal));
    const address = call.args.shipToKeyword
      ? selectUnique(addressResponse.items, call.args.shipToKeyword, (item) => [item.shipToName])
      : addressResponse.items.find((item) => item.isDefault) ?? (addressResponse.items.length === 1 ? addressResponse.items[0] : undefined);
    if (!address) return localMatchError(call.id, '配送先を1件に特定できません。配送先名も入力してください。');

    const lines: AiOrderDraft['lines'] = [];
    for (const requested of call.args.lines) {
      const productResponse = await withRetry(() => searchProducts(requested.productKeyword, 20, signal));
      const product = selectUnique(productResponse.items, requested.productKeyword, (item) => [
        item.productCode,
        item.productName,
        item.modelNo,
      ]);
      if (!product) return localMatchError(call.id, `商品「${requested.productKeyword}」を1件に特定できません。商品コードなど、より正確な検索語を入力してください。`);
      const price = await withRetry(() => resolvePrice(customer.id, product.id, undefined, signal));
      lines.push({
        productId: product.id,
        productCode: product.productCode,
        productName: product.productName,
        quantity: requested.quantity,
        orderUnit: product.unit,
        unitPrice: price.unitPrice,
      });
    }

    const draft: AiOrderDraft = {
      draftId: crypto.randomUUID(),
      customerId: customer.id,
      customerName: customer.clinicName,
      shipToId: address.id,
      shipToName: address.shipToName,
      orderChannel: call.args.orderChannel,
      ...(call.args.customerRequestNote ? { customerRequestNote: call.args.customerRequestNote } : {}),
      lines,
    };
    return {
      result: { toolCallId: call.id, ok: true, data: { applied: true } },
      observed: {},
      stop: { draft },
    };
  } catch (error) {
    if (isAbortError(error)) throw error;
    return localMatchError(call.id, '下書きの照合に失敗しました。通常画面で確認するか、時間をおいて再試行してください。');
  }
}

function selectUnique<T>(items: T[], keyword: string, values: (item: T) => string[]): T | undefined {
  const normalized = keyword.trim().toLocaleLowerCase('ja-JP');
  const exact = items.filter((item) => values(item).some((value) => value.trim().toLocaleLowerCase('ja-JP') === normalized));
  if (exact.length === 1) return exact[0];
  return items.length === 1 ? items[0] : undefined;
}

function localMatchError(toolCallId: string, message: string): ToolExecution {
  return {
    result: { toolCallId, ok: false, errorCode: 'LOCAL_MATCH_REQUIRED' },
    observed: {},
    stop: { question: { question: message } },
  };
}

async function withRetry<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (isAbortError(error)) throw error;
    await new Promise((resolve) => window.setTimeout(resolve, 500));
    return work();
  }
}

function isAbortError(error: unknown): boolean {
  return (error as { name?: string } | null)?.name === 'AbortError';
}
