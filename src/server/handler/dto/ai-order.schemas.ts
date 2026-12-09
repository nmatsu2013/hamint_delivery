import {
  agentNextRequestSchema,
  aiOrderCancelRequestSchema,
  aiOrderCompleteRequestSchema,
  aiOrderResultsRequestSchema,
} from '../../../shared/ai-order.schemas.js';

/** HTTP入力スキーマはFrontendと共通のZodを使う。 */
export const AgentNextRequestSchema = agentNextRequestSchema;
export const AiOrderResultsRequestSchema = aiOrderResultsRequestSchema;
export const AiOrderCompleteRequestSchema = aiOrderCompleteRequestSchema;
export const AiOrderCancelRequestSchema = aiOrderCancelRequestSchema;
