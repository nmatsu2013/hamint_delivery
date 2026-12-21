import { describe, expect, it } from 'vitest';
import {
  MAX_ORDER_DOCUMENT_BYTES,
  validateOrderDocumentFile,
} from '../../src/server/domain/entities/order-document';
import {
  SimpleOrderDocumentExtractor,
  extractPdfText,
} from '../../src/server/adapter/order-document-extractor';

const bytes = (...values: number[]) => new Uint8Array(values);
const pdf = (body: string) => new TextEncoder().encode(`%PDF-1.4\n${body}\n%%EOF`);

describe('validateOrderDocumentFile', () => {
  it('PDF/JPEG/PNG/WebPのシグネチャを受理する', () => {
    expect(validateOrderDocumentFile({ mimeType: 'application/pdf', bytes: pdf('') }).ok).toBe(true);
    expect(validateOrderDocumentFile({ mimeType: 'image/jpeg', bytes: bytes(0xff, 0xd8, 0xff, 0xe0) }).ok).toBe(true);
    expect(validateOrderDocumentFile({ mimeType: 'image/png', bytes: bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a) }).ok).toBe(true);
    expect(validateOrderDocumentFile({ mimeType: 'image/webp', bytes: new TextEncoder().encode('RIFF0000WEBP') }).ok).toBe(true);
  });

  it('SVG・実行ファイル・MIME偽装を拒否する', () => {
    expect(validateOrderDocumentFile({ mimeType: 'image/svg+xml', bytes: new TextEncoder().encode('<svg/>') }).ok).toBe(false);
    expect(validateOrderDocumentFile({ mimeType: 'image/png', bytes: bytes(0x4d, 0x5a, 0x90) }).ok).toBe(false);
  });

  it('暗号化PDFを拒否する', () => {
    const result = validateOrderDocumentFile({
      mimeType: 'application/pdf',
      bytes: pdf('<< /Encrypt 1 0 R >>'),
    });
    expect(result).toEqual({ ok: false, message: '暗号化されたPDFは登録できません。' });
  });

  it('10MBを超えるファイルを拒否する', () => {
    const huge = new Uint8Array(MAX_ORDER_DOCUMENT_BYTES + 1);
    huge.set([0x25, 0x50, 0x44, 0x46, 0x2d]);
    const result = validateOrderDocumentFile({ mimeType: 'application/pdf', bytes: huge });
    expect(result.ok).toBe(false);
  });
});

describe('SimpleOrderDocumentExtractor', () => {
  it('非圧縮PDFの埋め込み文字を抽出する', async () => {
    const result = extractPdfText(pdf('BT (Order No. 123) Tj ET\nBT (Thread x10) Tj ET'));
    expect(result.text).toContain('Order No. 123');
    expect(result.text).toContain('Thread x10');
    expect(result.warnings).toHaveLength(0);
  });

  it('文字を抽出できないPDFは推測せず警告を返す', async () => {
    const extractor = new SimpleOrderDocumentExtractor();
    const result = await extractor.extract({
      fileName: 'scan.pdf',
      mimeType: 'application/pdf',
      bytes: pdf('binary'),
    });
    expect(result.text).toBe('');
    expect(result.warnings.length).toBeGreaterThan(0);
  });

  it('画像はOCRプロバイダー未設定の警告を返す', async () => {
    const extractor = new SimpleOrderDocumentExtractor();
    const result = await extractor.extract({
      fileName: 'order.png',
      mimeType: 'image/png',
      bytes: bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a),
    });
    expect(result.text).toBe('');
    expect(result.warnings[0]).toContain('画像OCRプロバイダー');
  });
});
