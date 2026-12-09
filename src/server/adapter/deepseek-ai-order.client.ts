import { AiTimeoutError, AiUpstreamError } from '../domain/errors/domain.error.js';
import type {
  AiOrderClient,
  AiOrderClientReply,
} from '../domain/gateways/ai-order-client.interface.js';
import type { AiChatMessage } from '../../shared/ai-order.types.js';
import { AI_ORDER_TOOL_DEFINITIONS } from '../ai/ai-order-tool-catalog.js';

export interface DeepSeekAiOrderClientOptions {
  apiKey: string;
  model: string;
  baseUrl?: string;
  timeoutMs?: number;
  fetch?: typeof fetch;
}

interface DeepSeekToolCall {
  id?: string;
  type?: string;
  function?: { name?: string; arguments?: string };
}

interface DeepSeekChatMessage {
  role?: string;
  content?: string | null;
  tool_calls?: DeepSeekToolCall[];
  tool_call_id?: string;
}

interface DeepSeekResponse {
  choices?: Array<{ message?: DeepSeekChatMessage }>;
}

const MAX_TOOL_CALLS = 10;

/** DeepSeek Chat Completions API（Tool Calling）のadapter。 */
export class DeepSeekAiOrderClient implements AiOrderClient {
  private readonly fetchImpl: typeof fetch;
  private readonly endpoint: string;

  constructor(private readonly options: DeepSeekAiOrderClientOptions) {
    if (!options.apiKey.trim()) {
      throw new Error('DEEPSEEK_API_KEY is required');
    }
    if (!options.model.trim()) {
      throw new Error('DEEPSEEK_MODEL is required');
    }
    this.fetchImpl = options.fetch ?? globalThis.fetch;
    const base = (options.baseUrl ?? 'https://api.deepseek.com').replace(/\/+$/, '');
    this.endpoint = `${base}/chat/completions`;
  }

  async nextTurn(input: { messages: AiChatMessage[] }): Promise<AiOrderClientReply> {
    let response: Response;
    try {
      response = await this.fetchImpl(this.endpoint, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${this.options.apiKey}`,
        },
        body: JSON.stringify({
          model: this.options.model,
          messages: input.messages.map(toDeepSeekMessage),
          tools: AI_ORDER_TOOL_DEFINITIONS,
          tool_choice: 'auto',
          temperature: 0.2,
          max_tokens: 4000,
          stream: false,
        }),
        signal: AbortSignal.timeout(this.options.timeoutMs ?? 15_000),
      });
    } catch (error) {
      if (isTimeoutError(error)) {
        throw new AiTimeoutError();
      }
      throw new AiUpstreamError();
    }

    if (!response.ok) {
      // レスポンス本文はログや例外に含めない（機密・プロンプトの漏えい防止）。
      throw new AiUpstreamError(
        response.status === 429
          ? 'AIの利用が集中しています。時間をおいて再試行してください。'
          : undefined,
      );
    }

    let data: DeepSeekResponse;
    try {
      data = (await response.json()) as DeepSeekResponse;
    } catch {
      throw new AiUpstreamError('AIの応答を解析できませんでした。');
    }

    const message = data.choices?.[0]?.message;
    if (!message) {
      throw new AiUpstreamError('AIの応答が空でした。');
    }

    const rawCalls = Array.isArray(message.tool_calls) ? message.tool_calls : [];
    if (rawCalls.length > MAX_TOOL_CALLS) {
      throw new AiUpstreamError('AIが一度に要求した操作が多すぎます。');
    }

    const calls = rawCalls.map((call, index) => {
      const name = call.function?.name;
      if (!name) {
        throw new AiUpstreamError('AIの操作要求に名前がありません。');
      }
      let args: unknown;
      try {
        args = JSON.parse(call.function?.arguments || '{}') as unknown;
      } catch {
        throw new AiUpstreamError('AIの操作引数を解析できませんでした。');
      }
      return {
        id: call.id?.trim() || `call_${index + 1}`,
        name,
        args,
      };
    });

    const content = typeof message.content === 'string' ? message.content.trim() : '';
    if (!content && calls.length === 0) {
      throw new AiUpstreamError('AIの応答が空でした。');
    }

    return {
      text: content ? content.slice(0, 4000) : null,
      calls,
    };
  }
}

function toDeepSeekMessage(message: AiChatMessage): Record<string, unknown> {
  if (message.role === 'tool') {
    return {
      role: 'tool',
      tool_call_id: message.toolCallId ?? '',
      content: message.content,
    };
  }
  if (message.role === 'assistant' && message.toolCalls?.length) {
    return {
      role: 'assistant',
      content: message.content || null,
      tool_calls: message.toolCalls.map((call) => ({
        id: call.id,
        type: 'function',
        function: { name: call.name, arguments: JSON.stringify(call.args) },
      })),
    };
  }
  return { role: message.role, content: message.content };
}

function isTimeoutError(error: unknown): boolean {
  const name = (error as { name?: string } | null)?.name;
  return name === 'TimeoutError' || name === 'AbortError';
}
