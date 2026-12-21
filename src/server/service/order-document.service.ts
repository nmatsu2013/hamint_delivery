import { createHash, randomUUID } from 'node:crypto';
import { BusinessRuleViolationError, ValidationError } from '../domain/errors/domain.error.js';
import type { Actor } from '../domain/entities/actor.entity.js';
import {
  MAX_ORDER_DOCUMENT_FILES_PER_SESSION,
  validateOrderDocumentFile,
  type OrderDocumentAttachment,
  type OrderDocumentExtractor,
} from '../domain/entities/order-document.js';
import type { IUnitOfWork } from '../domain/repositories/unit-of-work.interface.js';

const ATTACHMENT_TTL_MS = 24 * 60 * 60 * 1000;

interface StoredAttachment extends OrderDocumentAttachment {
  createdAtMs: number;
}

/** 原本と抽出結果は業務DBへ永続保存せず、メモリ上で処理完了または24時間後に破棄する。 */
export class OrderDocumentService {
  private readonly store = new Map<string, StoredAttachment[]>();

  constructor(
    private readonly extractor: OrderDocumentExtractor,
    private readonly uow?: IUnitOfWork,
  ) {}

  private cleanup(now = Date.now()): void {
    for (const [sessionId, items] of this.store) {
      const alive = items.filter((item) => now - item.createdAtMs <= ATTACHMENT_TTL_MS);
      if (alive.length === 0) this.store.delete(sessionId);
      else this.store.set(sessionId, alive);
    }
  }

  list(sessionId: string): OrderDocumentAttachment[] {
    this.cleanup();
    return (this.store.get(sessionId) ?? []).map(({ createdAtMs: _ms, ...rest }) => rest);
  }

  private async audit(
    actor: Actor,
    attachmentId: string,
    action: 'INSERT' | 'DELETE',
    data: Record<string, unknown>,
  ): Promise<void> {
    if (!this.uow?.repos?.auditLogs?.save) return;
    try {
      await this.uow.run(
        (repos) =>
          repos.auditLogs.save(
            { tableName: 'ai_order_attachments', recordId: attachmentId, action, newData: data },
            actor.id,
          ),
        actor,
      );
    } catch {
      // 監査ログ書き込み失敗で添付処理自体は失敗にしない
    }
  }

  async attach(
    actor: Actor,
    sessionId: string,
    file: { fileName: string; mimeType: string; bytes: Uint8Array },
  ): Promise<OrderDocumentAttachment> {
    this.cleanup();
    const validation = validateOrderDocumentFile({ mimeType: file.mimeType, bytes: file.bytes });
    if (!validation.ok) {
      throw new ValidationError(validation.message);
    }
    const items = this.store.get(sessionId) ?? [];
    if (items.length >= MAX_ORDER_DOCUMENT_FILES_PER_SESSION) {
      throw new BusinessRuleViolationError('1回の会話に添付できるファイルは5件までです');
    }
    const sha256 = createHash('sha256').update(file.bytes).digest('hex');
    if (items.some((item) => item.sha256 === sha256)) {
      throw new ValidationError('同じファイルが既に送信されています');
    }
    const attachment: StoredAttachment = {
      id: randomUUID(),
      sessionId,
      fileName: file.fileName,
      mimeType: validation.mimeType,
      size: file.bytes.length,
      status: 'processing',
      sha256,
      extraction: null,
      error: null,
      createdAt: new Date().toISOString(),
      createdAtMs: Date.now(),
    };
    items.push(attachment);
    this.store.set(sessionId, items);
    await this.audit(actor, attachment.id, 'INSERT', {
      event: 'UPLOAD',
      sessionId,
      fileName: attachment.fileName,
      mimeType: attachment.mimeType,
      size: attachment.size,
    });
    try {
      const extraction = await this.extractor.extract({
        fileName: attachment.fileName,
        mimeType: attachment.mimeType,
        bytes: file.bytes,
      });
      attachment.extraction = extraction;
      attachment.status = 'extracted';
      await this.audit(actor, attachment.id, 'INSERT', {
        event: 'EXTRACT_SUCCESS',
        sessionId,
        fileName: attachment.fileName,
        warningCount: extraction.warnings.length,
      });
    } catch {
      attachment.status = 'failed';
      attachment.error = '注文書ファイルの読み取りに失敗しました。';
      await this.audit(actor, attachment.id, 'INSERT', {
        event: 'EXTRACT_FAILED',
        sessionId,
        fileName: attachment.fileName,
      });
    }
    const { createdAtMs: _ms, ...result } = attachment;
    return result;
  }

  async remove(actor: Actor, sessionId: string, attachmentId: string): Promise<void> {
    this.cleanup();
    const items = this.store.get(sessionId) ?? [];
    const target = items.find((item) => item.id === attachmentId);
    if (!target) {
      throw new ValidationError('添付ファイルが見つかりません');
    }
    this.store.set(
      sessionId,
      items.filter((item) => item.id !== attachmentId),
    );
    await this.audit(actor, attachmentId, 'DELETE', {
      event: 'DELETE',
      sessionId,
      fileName: target.fileName,
    });
  }
}
