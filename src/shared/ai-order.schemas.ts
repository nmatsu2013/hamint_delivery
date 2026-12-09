import { z } from 'zod';
import type { AiOrderDraft, ToolArgsMap, ToolCall, ToolName } from './ai-order.types';

const uuid = z.string().uuid();
const dateString = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'YYYY-MM-DD形式で入力してください');

export const aiOrderStatusSchema = z.enum([
  'idle',
  'running',
  'needs_input',
  'awaiting_approval',
  'submitting',
  'completed',
  'failed',
  'cancelled',
]);

export const aiOrderLineDraftSchema = z
  .object({
    productId: uuid,
    productCode: z.string().trim().min(1).max(100),
    productName: z.string().trim().min(1).max(200),
    quantity: z.number().int().min(1).max(999_999),
    orderUnit: z.string().trim().min(1).max(50).nullable(),
    pieceQty: z.number().int().min(0).max(99_999_999).nullable().optional(),
    productNote: z.string().max(1000).nullable().optional(),
    unitPrice: z.number().min(0).max(1_000_000_000),
  })
  .strict();

/** 確定済みの受注下書き（draftId必須）。 */
export const aiOrderDraftSchema = z
  .object({
    draftId: uuid,
    customerId: uuid,
    customerName: z.string().trim().min(1).max(200),
    shipToId: uuid,
    shipToName: z.string().trim().min(1).max(200),
    requestedDate: dateString.optional(),
    note: z.string().max(2000).optional(),
    salesRep: z.string().trim().max(100).nullable().optional(),
    orderChannel: z.string().trim().min(1).max(100),
    dealType: z.string().trim().max(100).nullable().optional(),
    billingNote: z.string().max(2000).nullable().optional(),
    lines: z.array(aiOrderLineDraftSchema).min(1).max(50),
  })
  .strict();

/**
 * モデルが返す下書き。draftIdはモデルに生成させず、Gateway側で採番する。
 * （モデルがUUIDを捏造して検証落ちするのを避ける）
 */
export const aiOrderDraftModelSchema = aiOrderDraftSchema
  .omit({ draftId: true })
  .extend({ draftId: uuid.optional() });

const searchArgsSchema = z
  .object({
    keyword: z.string().trim().min(1).max(100),
    limit: z.number().int().min(1).max(20).optional(),
  })
  .strict();

const addressesArgsSchema = z.object({ customerId: uuid }).strict();
const priceArgsSchema = z.object({ customerId: uuid, productId: uuid }).strict();
const inspectBusinessSchemaArgsSchema = z
  .object({ table: z.string().trim().min(1).max(100).optional() })
  .strict();
const queryBusinessDatabaseArgsSchema = z
  .object({
    sql: z.string().trim().min(1).max(8000),
    params: z.array(z.union([z.string().max(2000), z.number(), z.boolean(), z.null()])).max(50).optional(),
  })
  .strict();

export const askUserArgsSchema = z
  .object({
    question: z.string().trim().min(1).max(1000),
    choices: z
      .array(
        z
          .object({
            value: z.string().trim().min(1).max(200),
            label: z.string().trim().min(1).max(200),
          })
          .strict(),
      )
      .min(1)
      .max(20)
      .optional(),
  })
  .strict();

/** Tool名ごとの引数スキーマ。 */
export const toolArgsSchemas = {
  inspectBusinessSchema: inspectBusinessSchemaArgsSchema,
  queryBusinessDatabase: queryBusinessDatabaseArgsSchema,
  searchCustomers: searchArgsSchema,
  getCustomerAddresses: addressesArgsSchema,
  searchProducts: searchArgsSchema,
  getPrice: priceArgsSchema,
  fillOrderForm: aiOrderDraftModelSchema,
  askUser: askUserArgsSchema,
} as const;

export const AI_ORDER_TOOL_NAMES: readonly ToolName[] = [
  'inspectBusinessSchema',
  'queryBusinessDatabase',
  'searchCustomers',
  'getCustomerAddresses',
  'searchProducts',
  'getPrice',
  'fillOrderForm',
  'askUser',
];

export function isKnownToolName(name: string): name is ToolName {
  return (AI_ORDER_TOOL_NAMES as readonly string[]).includes(name);
}

export const toolCallSchema = z.discriminatedUnion('name', [
  z.object({ id: z.string().min(1).max(200), name: z.literal('inspectBusinessSchema'), args: inspectBusinessSchemaArgsSchema }).strict(),
  z.object({ id: z.string().min(1).max(200), name: z.literal('queryBusinessDatabase'), args: queryBusinessDatabaseArgsSchema }).strict(),
  z.object({ id: z.string().min(1).max(200), name: z.literal('searchCustomers'), args: searchArgsSchema }).strict(),
  z
    .object({ id: z.string().min(1).max(200), name: z.literal('getCustomerAddresses'), args: addressesArgsSchema })
    .strict(),
  z.object({ id: z.string().min(1).max(200), name: z.literal('searchProducts'), args: searchArgsSchema }).strict(),
  z.object({ id: z.string().min(1).max(200), name: z.literal('getPrice'), args: priceArgsSchema }).strict(),
  z.object({ id: z.string().min(1).max(200), name: z.literal('fillOrderForm'), args: aiOrderDraftSchema }).strict(),
  z.object({ id: z.string().min(1).max(200), name: z.literal('askUser'), args: askUserArgsSchema }).strict(),
]);

export const toolResultSchema = z
  .object({
    toolCallId: z.string().min(1).max(200),
    ok: z.boolean(),
    data: z.unknown().optional(),
    errorCode: z.string().max(100).optional(),
    errorMessage: z.string().max(1000).optional(),
  })
  .strict();

export const agentNextRequestSchema = z
  .object({
    requestId: uuid,
    sessionId: uuid.optional(),
    revision: z.number().int().min(0).max(100_000).optional(),
    input: z.string().trim().min(1).max(4000).optional(),
    results: z.array(toolResultSchema).min(1).max(10).optional(),
  })
  .strict()
  .refine((value) => (value.input === undefined) !== (value.results === undefined), {
    message: 'inputとresultsはどちらか一方だけ指定してください',
  })
  .refine(
    (value) =>
      value.input !== undefined || (value.sessionId !== undefined && value.revision !== undefined),
    { message: 'resultsを送る場合はsessionIdとrevisionが必要です' },
  );

export const agentNextResponseSchema = z
  .object({
    sessionId: uuid,
    revision: z.number().int().min(1).max(100_000),
    status: aiOrderStatusSchema,
    calls: z.array(toolCallSchema).max(10),
    message: z.string().max(4000).optional(),
    done: z.boolean(),
  })
  .strict();

export const aiOrderResultsRequestSchema = z
  .object({
    requestId: uuid,
    sessionId: uuid,
    revision: z.number().int().min(0).max(100_000),
    results: z.array(toolResultSchema).min(1).max(10),
  })
  .strict();

export const aiOrderCompleteRequestSchema = z
  .object({
    sessionId: uuid,
    orderId: uuid,
    orderNo: z.string().trim().min(1).max(100),
  })
  .strict();

export const aiOrderCancelRequestSchema = z.object({ sessionId: uuid }).strict();

export const aiChatMessageSchema = z
  .object({
    id: z.string().min(1).max(200),
    role: z.enum(['system', 'user', 'assistant', 'tool']),
    content: z.string().max(4000),
    createdAt: z.string().min(1).max(50),
    toolCalls: z.array(toolCallSchema).max(10).optional(),
    toolCallId: z.string().max(200).optional(),
    toolName: z
      .enum([
        'inspectBusinessSchema',
        'queryBusinessDatabase',
        'searchCustomers',
        'getCustomerAddresses',
        'searchProducts',
        'getPrice',
        'fillOrderForm',
        'askUser',
      ])
      .optional(),
  })
  .strict();

export const aiOrderSessionSnapshotSchema = z
  .object({
    sessionId: uuid,
    status: aiOrderStatusSchema,
    revision: z.number().int().min(0).max(100_000),
    messages: z.array(aiChatMessageSchema).max(200),
    draft: aiOrderDraftSchema.nullable(),
    pendingQuestion: z
      .object({
        question: z.string().max(1000),
        choices: z
          .array(z.object({ value: z.string().max(200), label: z.string().max(200) }).strict())
          .max(20)
          .optional(),
      })
      .strict()
      .nullable(),
    orderId: uuid.nullable(),
    orderNo: z.string().max(100).nullable(),
  })
  .strict();

export const aiFeaturesSchema = z
  .object({ aiOrderEnabled: z.boolean(), aiOrderMaxSteps: z.number().int().min(1).max(50) })
  .strict();

/**
 * モデルが返したTool引数を検証する。
 * 不正な引数はZodErrorになる（呼び出し側でAI_UPSTREAM_ERRORへ変換）。
 */
export function parseToolArgs<K extends ToolName>(name: K, args: unknown): ToolArgsMap[K] {
  const schema = toolArgsSchemas[name];
  return schema.parse(args) as ToolArgsMap[K];
}

export function parseToolCall(value: unknown): ToolCall {
  return toolCallSchema.parse(value) as ToolCall;
}

export type ParsedFillOrderFormArgs = AiOrderDraft;
