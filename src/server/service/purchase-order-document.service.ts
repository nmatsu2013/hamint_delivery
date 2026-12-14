import { randomUUID } from 'node:crypto';
import type { Actor } from '../domain/entities/actor.entity.js';
import type {
  PurchaseOrderDocumentEntity,
  PurchaseOrderDocumentLineEntity,
  SavePurchaseOrderDocumentInput,
} from '../domain/entities/purchase-order-document.entity.js';
import type { IUnitOfWork } from '../domain/repositories/unit-of-work.interface.js';
import { clampPageSize, parseOffset } from '../config/constants.js';
import { ensureFound } from './service-support.js';

export interface PurchaseOrderDocumentListQuery {
  search?: string;
  status?: '下書き' | '確定';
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
  createdAt = new Date().toISOString(),
): PurchaseOrderDocumentEntity {
  const lines = buildLines(id, input);
  const now = new Date().toISOString();
  return {
    id,
    documentNo,
    status: input.status,
    orderDate: input.orderDate,
    shippingDate: input.shippingDate ?? null,
    reservationDate: input.reservationDate ?? null,
    currency: input.currency,
    supplierName: input.supplierName.trim(),
    supplierContact: nullable(input.supplierContact),
    supplierTel: nullable(input.supplierTel),
    recipientCompany: nullable(input.recipientCompany),
    recipientName: nullable(input.recipientName),
    recipientAddress: nullable(input.recipientAddress),
    recipientTel: nullable(input.recipientTel),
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
      limit,
      offset,
    });
    return { ...result, limit, offset };
  }

  async get(id: string) {
    return ensureFound(await this.uow.repos.purchaseOrderDocuments.findById(id), '発注書', id);
  }

  async create(input: SavePurchaseOrderDocumentInput, actor: Actor) {
    return this.uow.run(async (repos) => {
      const id = randomUUID();
      const documentNo = await repos.purchaseOrderDocuments.generateDocumentNo(new Date(`${input.orderDate}T00:00:00Z`));
      const document = mergeDocument(id, documentNo, input);
      await repos.purchaseOrderDocuments.save(document, document.lines, actor.id);
      return ensureFound(await repos.purchaseOrderDocuments.findById(id), '発注書', id);
    }, actor);
  }

  async update(id: string, input: SavePurchaseOrderDocumentInput, actor: Actor) {
    return this.uow.run(async (repos) => {
      const existing = ensureFound(await repos.purchaseOrderDocuments.findById(id), '発注書', id);
      const document = mergeDocument(id, existing.documentNo, input, existing.createdAt);
      await repos.purchaseOrderDocuments.update(document, document.lines, actor.id);
      return ensureFound(await repos.purchaseOrderDocuments.findById(id), '発注書', id);
    }, actor);
  }
}
