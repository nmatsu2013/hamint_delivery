import type {
  OrderDocumentExtraction,
  OrderDocumentExtractor,
  OrderDocumentExtractorInput,
} from '../domain/entities/order-document.js';

/**
 * 外部OCR・画像理解サービスが未決定の間の簡易抽出アダプター。
 * PDFは埋め込みテキストを優先抽出し、文字が無い場合は警告を返す。
 * 画像はOCRプロバイダー接続後にこのアダプターを差し替える。
 */
export class SimpleOrderDocumentExtractor implements OrderDocumentExtractor {
  async extract(input: OrderDocumentExtractorInput): Promise<OrderDocumentExtraction> {
    if (input.mimeType === 'application/pdf') {
      return extractPdfText(input.bytes);
    }
    return {
      text: '',
      tables: [],
      warnings: [
        '画像OCRプロバイダーが未設定のため、画像から文字を抽出できませんでした。ファイル内容を確認して手入力してください。',
      ],
    };
  }
}

function unescapePdfString(value: string): string {
  return value
    .replace(/\\([()\\])/g, '$1')
    .replace(/\\n/g, '\n')
    .replace(/\\r/g, '')
    .replace(/\\t/g, '\t');
}

/** 非圧縮PDFのテキスト演算子を簡易的に読む。圧縮ストリームは対象外。 */
export function extractPdfText(bytes: Uint8Array): OrderDocumentExtraction {
  const raw = Buffer.from(bytes).toString('latin1');
  const lines: string[] = [];
  const tjPattern = /\(((?:\\\\.|[^\\()])*)\)\s*Tj/g;
  let match: RegExpExecArray | null;
  while ((match = tjPattern.exec(raw)) !== null) {
    const text = unescapePdfString(match[1]);
    if (text.trim()) lines.push(text);
  }
  const arrayPattern = /\[((?:.|\n)*?)\]\s*TJ/g;
  while ((match = arrayPattern.exec(raw)) !== null) {
    const parts = [...match[1].matchAll(/\(((?:\\\\.|[^\\()])*)\)/g)].map((item) =>
      unescapePdfString(item[1]),
    );
    const text = parts.join('');
    if (text.trim()) lines.push(text);
  }
  const text = lines.join('\n').trim();
  if (!text) {
    return {
      text: '',
      tables: [],
      warnings: [
        'PDFから文字を抽出できませんでした。スキャンPDFの場合は内容を確認して手入力してください。',
      ],
    };
  }
  return { text, tables: [], warnings: [] };
}
