import type { AiChatMessage as AiChatMessageType } from '../../../../shared/ai-order.types';

const ROLE_LABEL: Record<string, string> = {
  user: '担当者',
  assistant: 'AI',
  system: 'システム',
};

/** 会話メッセージ1件。tool roleと本文なしのメッセージは表示しない。 */
export function AiChatMessage({ message }: { message: AiChatMessageType }) {
  if (message.role === 'tool' || !message.content.trim()) {
    return null;
  }
  return (
    <div className={`ai-message ai-message-${message.role}`}>
      <span className="ai-message-role">{ROLE_LABEL[message.role] ?? message.role}</span>
      <p>{message.content}</p>
    </div>
  );
}
