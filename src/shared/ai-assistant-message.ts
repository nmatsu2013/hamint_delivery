/** AIが英語だけの進行文を返した場合に、画面へ出す安全な日本語へ補正する。 */
export function normalizeAiAssistantMessage(
  content: string | null | undefined,
  toolNames: readonly string[] = [],
): string {
  const text = content?.trim() ?? '';
  if (!text || containsJapanese(text)) return text;

  if (toolNames.includes('fillPurchaseOrderDocumentForm')) {
    return '発注書作成画面に内容を反映します。';
  }
  if (toolNames.includes('fillOrderForm')) {
    return '受注内容を入力画面に反映します。';
  }
  if (toolNames.includes('askUser')) {
    return '確認が必要な項目があります。';
  }
  if (
    toolNames.includes('inspectBusinessSchema') ||
    toolNames.includes('queryBusinessDatabase') ||
    /purchase\s+order/i.test(text)
  ) {
    return '発注データを確認します。';
  }
  if (
    toolNames.some((name) =>
      ['searchCustomers', 'getCustomerAddresses', 'searchProducts', 'getProductPrice'].includes(name),
    )
  ) {
    return '必要な業務データを確認します。';
  }
  if (/fill|apply|reflect/i.test(text)) {
    return '入力画面に内容を反映します。';
  }
  return '内容を確認します。';
}

function containsJapanese(text: string): boolean {
  return /[\u3040-\u30ff\u3400-\u9fff]/u.test(text);
}
