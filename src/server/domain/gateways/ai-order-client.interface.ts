import type { AiChatMessage } from '../../../shared/ai-order.types.js';

/**
 * モデルが返した未検証のTool Call。
 * Tool名・引数のallowlist検証はServiceが行う。
 */
export interface AiOrderModelCall {
  id: string;
  name: string;
  args: unknown;
}

export interface AiOrderClientReply {
  /** 担当者へ表示する補足メッセージ（Markdownなしのプレーンテキスト） */
  text: string | null;
  calls: AiOrderModelCall[];
}

export interface AiOrderClient {
  /**
   * システムプロンプトと会話履歴をDeepSeekへ送り、次のTool Callを取得する。
   * 失敗時はAiTimeoutError / AiUpstreamErrorを投げる。
   */
  nextTurn(input: { messages: AiChatMessage[] }): Promise<AiOrderClientReply>;
}
