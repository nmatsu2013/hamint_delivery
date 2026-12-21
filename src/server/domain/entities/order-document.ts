export interface OrderDocumentExtraction {
  text: string;
  tables: Array<{ rows: string[][] }>;
  warnings: string[];
}

export interface OrderDocumentExtractorInput {
  fileName: string;
  mimeType: string;
  bytes: Uint8Array;
}

/** 注文書ファイル（PDF/画像）の文字・表抽出を外部プロバイダーから隔離するポート。 */
export interface OrderDocumentExtractor {
  extract(input: OrderDocumentExtractorInput): Promise<OrderDocumentExtraction>;
}

export interface OrderDocumentAttachment {
  id: string;
  sessionId: string;
  fileName: string;
  mimeType: string;
  size: number;
  status: 'processing' | 'extracted' | 'failed';
  sha256: string;
  extraction: OrderDocumentExtraction | null;
  error: string | null;
  createdAt: string;
}

export const ALLOWED_ORDER_DOCUMENT_MIMES = [
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;
export type AllowedOrderDocumentMime = (typeof ALLOWED_ORDER_DOCUMENT_MIMES)[number];

export const MAX_ORDER_DOCUMENT_BYTES = 10 * 1024 * 1024;
export const MAX_ORDER_DOCUMENT_FILES_PER_SESSION = 5;

function hasPrefix(bytes: Uint8Array, prefix: readonly number[], offset = 0): boolean {
  if (bytes.length < offset + prefix.length) return false;
  return prefix.every((value, index) => bytes[offset + index] === value);
}

/**
 * MIME種別だけでなくファイルシグネチャも検証する。
 * 実行ファイル・SVG・暗号化PDF等は拒否する。
 */
export function validateOrderDocumentFile(input: {
  mimeType: string;
  bytes: Uint8Array;
}): { ok: true; mimeType: AllowedOrderDocumentMime } | { ok: false; message: string } {
  const { mimeType, bytes } = input;
  if (!(ALLOWED_ORDER_DOCUMENT_MIMES as readonly string[]).includes(mimeType)) {
    return {
      ok: false,
      message: 'PDF、JPEG、PNG、WebPのファイルのみ登録できます。',
    };
  }
  if (bytes.length === 0) {
    return { ok: false, message: 'ファイルが空です。' };
  }
  if (bytes.length > MAX_ORDER_DOCUMENT_BYTES) {
    return { ok: false, message: 'ファイルは1件10MB以下にしてください。' };
  }
  if (mimeType === 'application/pdf') {
    if (!hasPrefix(bytes, [0x25, 0x50, 0x44, 0x46, 0x2d])) {
      return { ok: false, message: 'PDFファイルの形式が不正です。' };
    }
    const head = Buffer.from(bytes.slice(0, Math.min(bytes.length, 8192))).toString('latin1');
    if (/\/Encrypt\s/.test(head)) {
      return { ok: false, message: '暗号化されたPDFは登録できません。' };
    }
    return { ok: true, mimeType: mimeType as AllowedOrderDocumentMime };
  }
  if (mimeType === 'image/jpeg') {
    if (!hasPrefix(bytes, [0xff, 0xd8, 0xff])) {
      return { ok: false, message: 'JPEG画像の形式が不正です。' };
    }
    return { ok: true, mimeType: mimeType as AllowedOrderDocumentMime };
  }
  if (mimeType === 'image/png') {
    if (!hasPrefix(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
      return { ok: false, message: 'PNG画像の形式が不正です。' };
    }
    return { ok: true, mimeType: mimeType as AllowedOrderDocumentMime };
  }
  // image/webp: RIFF....WEBP
  if (!hasPrefix(bytes, [0x52, 0x49, 0x46, 0x46]) || !hasPrefix(bytes, [0x57, 0x45, 0x42, 0x50], 8)) {
    return { ok: false, message: 'WebP画像の形式が不正です。' };
  }
  return { ok: true, mimeType: mimeType as AllowedOrderDocumentMime };
}
