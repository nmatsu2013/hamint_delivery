import { randomUUID } from 'node:crypto';
import type { Actor } from '../domain/entities/actor.entity.js';
import type {
  PurchaseOrderDocumentEntity,
  PurchaseOrderDocumentLineEntity,
  PurchaseOrderDocumentSourceEntity,
  SavePurchaseOrderDocumentInput,
} from '../domain/entities/purchase-order-document.entity.js';
import type { IUnitOfWork } from '../domain/repositories/unit-of-work.interface.js';
import { clampPageSize, parseOffset } from '../config/constants.js';
import { ensureFound } from './service-support.js';

export interface PurchaseOrderDocumentListQuery {
  search?: string;
  status?: '下書き' | '確定';
  customerId?: string;
  limit?: number;
  offset?: number;
}

function nullable(value: string | null | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

function buildLines(documentId: string, input: SavePurchaseOrderDocumentInput): PurchaseOrderDocumentLineEntity[] {
  return input.lines.map((line, index) => ({
    id: randomUUID(),
    documentId,
    lineNo: index + 1,
    productName: line.productName.trim(),
    productCode: nullable(line.productCode),
    quantity: line.quantity,
    unitPrice: line.unitPrice,
    lineNote: nullable(line.lineNote),
  }));
}

function mergeDocument(
  id: string,
  documentNo: string,
  input: SavePurchaseOrderDocumentInput,
  source: PurchaseOrderDocumentSourceEntity | null,
  createdAt = new Date().toISOString(),
): PurchaseOrderDocumentEntity {
  const lines = buildLines(id, input);
  const now = new Date().toISOString();
  return {
    id,
    documentNo,
    sourcePurchaseOrderId: source?.sourcePurchaseOrderId ?? null,
    sourcePurchaseOrderNo: source?.sourcePurchaseOrderNo ?? null,
    salesOrderId: source?.salesOrderId ?? null,
    salesOrderNo: source?.salesOrderNo ?? null,
    status: input.status,
    orderDate: input.orderDate,
    shippingDate: input.shippingDate ?? null,
    reservationDate: input.reservationDate ?? null,
    currency: input.currency,
    supplierName: input.supplierName.trim(),
    supplierContact: nullable(input.supplierContact),
    supplierTel: nullable(input.supplierTel),
    recipientCompany: nullable(input.recipientCompany) ?? source?.recipientCompany ?? null,
    recipientName: nullable(input.recipientName) ?? source?.recipientName ?? null,
    recipientAddress: nullable(input.recipientAddress) ?? source?.recipientAddress ?? null,
    recipientTel: nullable(input.recipientTel) ?? source?.recipientTel ?? null,
    issuerName: input.issuerName.trim(),
    issuerContact: nullable(input.issuerContact),
    issuerTel: nullable(input.issuerTel),
    introduction: input.introduction.trim(),
    note: nullable(input.note),
    totalAmount: lines.reduce((sum, line) => sum + line.quantity * line.unitPrice, 0),
    lines,
    createdAt,
    updatedAt: now,
  };
}

export class PurchaseOrderDocumentService {
  constructor(private readonly uow: IUnitOfWork) {}

  async list(query: PurchaseOrderDocumentListQuery) {
    const limit = clampPageSize(query.limit);
    const offset = parseOffset(query.offset);
    const result = await this.uow.repos.purchaseOrderDocuments.list({
      search: query.search?.trim() || undefined,
      status: query.status,
      customerId: query.customerId,
      limit,
      offset,
    });
    return { ...result, limit, offset };
  }

  async get(id: string) {
    const document = ensureFound(
      await this.uow.repos.purchaseOrderDocuments.findById(id),
      '発注書',
      id,
    );
    if (!document.sourcePurchaseOrderNo) return document;
    const source = await this.uow.repos.purchaseOrderDocuments.findSourceByPurchaseOrderNo(
      document.sourcePurchaseOrderNo,
    );
    if (!source) return document;
    return {
      ...document,
      recipientCompany: document.recipientCompany ?? source.recipientCompany,
      recipientName: document.recipientName ?? source.recipientName,
      recipientAddress: document.recipientAddress ?? source.recipientAddress,
      recipientTel: document.recipientTel ?? source.recipientTel,
    };
  }

  async getSource(purchaseOrderNo: string) {
    return ensureFound(
      await this.uow.repos.purchaseOrderDocuments.findSourceByPurchaseOrderNo(purchaseOrderNo.trim()),
      '紐付ける受注データ',
      purchaseOrderNo,
    );
  }

  async create(input: SavePurchaseOrderDocumentInput, actor: Actor) {
    return this.uow.run(async (repos) => {
      const id = randomUUID();
      const documentNo = await repos.purchaseOrderDocuments.generateDocumentNo(new Date(`${input.orderDate}T00:00:00Z`));
      const source = input.sourcePurchaseOrderNo
        ? await repos.purchaseOrderDocuments.findSourceByPurchaseOrderNo(input.sourcePurchaseOrderNo)
        : null;
      const document = mergeDocument(id, documentNo, input, source);
      await repos.purchaseOrderDocuments.save(document, document.lines, actor.id);
      return ensureFound(await repos.purchaseOrderDocuments.findById(id), '発注書', id);
    }, actor);
  }

  async update(id: string, input: SavePurchaseOrderDocumentInput, actor: Actor) {
    return this.uow.run(async (repos) => {
      const existing = ensureFound(await repos.purchaseOrderDocuments.findById(id), '発注書', id);
      const sourceNo = input.sourcePurchaseOrderNo ?? existing.sourcePurchaseOrderNo;
      const source = sourceNo
        ? await repos.purchaseOrderDocuments.findSourceByPurchaseOrderNo(sourceNo)
        : null;
      const document = mergeDocument(id, existing.documentNo, input, source, existing.createdAt);
      await repos.purchaseOrderDocuments.update(document, document.lines, actor.id);
      return ensureFound(await repos.purchaseOrderDocuments.findById(id), '発注書', id);
    }, actor);
  }

  async setStatus(id: string, status: '下書き' | '確定', actor: Actor) {
    return this.uow.run(async (repos) => {
      ensureFound(await repos.purchaseOrderDocuments.findById(id), '発注書', id);
      await repos.purchaseOrderDocuments.setStatus(id, status, actor.id);
      return ensureFound(await repos.purchaseOrderDocuments.findById(id), '発注書', id);
    }, actor);
  }
}
