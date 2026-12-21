/** AIが英語だけの進行文を返した場合に、画面へ出す安全な日本語へ補正する。 */
export function normalizeAiAssistantMessage(
  content: string | null | undefined,
  toolNames: readonly string[] = [],
): string {
  const text = content?.trim() ?? '';
  if (!text || containsJapanese(text)) return text;

  if (toolNames.includes('prepareOrderDraft')) {
    return '端末内で受注内容を照合します。';
  }
  if (toolNames.includes('preparePurchaseOrderDocumentDraft')) {
    return '端末内で発注データを照合し、発注書へ反映します。';
  }
  if (toolNames.includes('askUser')) {
    return '確認が必要な項目があります。';
  }
  if (/fill|apply|reflect/i.test(text)) {
    return '入力画面に内容を反映します。';
  }
  return '内容を確認します。';
}

function containsJapanese(text: string): boolean {
  return /[\u3040-\u30ff\u3400-\u9fff]/u.test(text);
}
