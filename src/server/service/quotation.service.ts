import { randomUUID } from 'node:crypto';
import {
  BusinessRuleViolationError,
  ValidationError,
} from '../domain/errors/domain.error.js';
import type { Actor } from '../domain/entities/actor.entity.js';
import type {
  ConvertQuotationInput,
  CreateQuotationInput,
  CreateQuotationLineInput,
  QuotationEntity,
  QuotationLineEntity,
  UpdateQuotationInput,
} from '../domain/entities/quotation.entity.js';
import type { SalesOrderEntity } from '../domain/entities/sales-order.entity.js';
import type { QuotationStatusFilter } from '../domain/repositories/quotation.repository.interface.js';
import type {
  IUnitOfWork,
  RepositoryContext,
} from '../domain/repositories/unit-of-work.interface.js';
import { clampPageSize, parseOffset } from '../config/constants.js';
import { todayAsUtcDate, todayInTokyo } from '../config/date.js';
import {
  ensureFound,
  ensureNonNegativeInteger,
  ensureOptionalDate,
  ensurePositiveInteger,
  normalizeOptionValue,
  normalizeText,
} from './service-support.js';
import type { SalesOrderService } from './sales-order.service.js';

export interface QuotationListQuery {
  customerId?: string;
  search?: string;
  status?: QuotationStatusFilter;
  limit?: number;
  offset?: number;
}

export class QuotationService {
  constructor(
    private readonly uow: IUnitOfWork,
    private readonly salesOrderService: SalesOrderService,
  ) {}

  async list(query: QuotationListQuery) {
    const limit = clampPageSize(query.limit);
    const offset = parseOffset(query.offset);
    const result = await this.uow.repos.quotations.list({
      customerId: query.customerId,
      search: query.search?.trim() || undefined,
      status: query.status,
      limit,
      offset,
    });
    return { ...result, limit, offset };
  }

  async getDetail(id: string): Promise<QuotationEntity> {
    return ensureFound(await this.uow.repos.quotations.findById(id), '見積', id);
  }

  private async buildLines(
    repos: RepositoryContext,
    quotationId: string,
    inputLines: CreateQuotationLineInput[],
  ): Promise<QuotationLineEntity[]> {
    if (inputLines.length === 0) {
      throw new ValidationError('見積明細を1件以上入力してください');
    }
    const lines: QuotationLineEntity[] = [];
    for (let i = 0; i < inputLines.length; i += 1) {
      const inputLine = inputLines[i];
      if (!inputLine) continue;
      ensurePositiveInteger(inputLine.quantity, '数量');
      if (inputLine.pieceQty !== undefined && inputLine.pieceQty !== null) {
        ensureNonNegativeInteger(inputLine.pieceQty, '本数');
      }
      if (
        inputLine.unitPrice !== undefined &&
        inputLine.unitPrice !== null &&
        (!Number.isFinite(inputLine.unitPrice) || inputLine.unitPrice < 0)
      ) {
        throw new ValidationError('単価は0以上である必要があります');
      }
      const product = await repos.products.findById(inputLine.productId);
      if (!product || !product.isActive) {
        throw new ValidationError('有効な製品を指定してください', {
          productId: inputLine.productId,
        });
      }
      const orderUnit =
        (await normalizeOptionValue(repos, 'order_unit', inputLine.orderUnit, '単位')) ?? null;
      const pieceQty =
        inputLine.pieceQty !== undefined && inputLine.pieceQty !== null
          ? inputLine.pieceQty
          : inputLine.quantity * product.packQty;

      lines.push({
        id: randomUUID(),
        quotationId,
        lineNo: i + 1,
        productId: product.id,
        productCode: product.productCode,
        productName: product.productName,
        quantity: inputLine.quantity,
        orderUnit,
        pieceQty,
        unitPrice: inputLine.unitPrice ?? null,
        currency: 'JPY',
        lineNote: normalizeText(inputLine.lineNote) ?? null,
      });
    }
    return lines;
  }

  async create(input: CreateQuotationInput, actor: Actor): Promise<QuotationEntity> {
    ensureOptionalDate(input.requestedDate, '見積依頼日');
    ensureOptionalDate(input.sentDate, '見積送付日');
    if (input.requestedDate && input.sentDate && input.sentDate < input.requestedDate) {
      throw new ValidationError('見積送付日は見積依頼日以降を指定してください');
    }
    return this.uow.run(async (repos) => {
      const customer = ensureFound(
        await repos.customers.findById(input.customerId),
        '顧客',
        input.customerId,
      );
      const salesRep =
        (await normalizeOptionValue(repos, 'sales_rep', input.salesRep, '営業担当')) ?? null;
      const requestMethod =
        (await normalizeOptionValue(
          repos,
          'order_channel',
          input.requestMethod,
          '見積方法',
        )) ?? null;

      const quotationId = randomUUID();
      const lines = await this.buildLines(repos, quotationId, input.lines);
      const customNo = normalizeText(input.quotationNo);
      if (customNo) {
        const dup = await repos.quotations.findByQuotationNo(customNo);
        if (dup) {
          throw new BusinessRuleViolationError(`見積番号 ${customNo} は既に使用されています`);
        }
      }
      const quotationNo =
        customNo ?? (await repos.quotations.generateQuotationNo(todayAsUtcDate()));

      const quotation: QuotationEntity = {
        id: quotationId,
        quotationNo,
        customerId: customer.id,
        customerName: customer.clinicName,
        salesRep,
        requestedDate: input.requestedDate ?? null,
        requestMethod,
        sentDate: input.sentDate ?? null,
        orderedDate: null,
        salesOrderId: null,
        note: normalizeText(input.note) ?? null,
        isActive: true,
        lines,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      await repos.quotations.save(quotation, lines);
      return ensureFound(await repos.quotations.findById(quotationId), '見積', quotationId);
    }, actor);
  }

  async update(id: string, input: UpdateQuotationInput, actor: Actor): Promise<QuotationEntity> {
    ensureOptionalDate(input.requestedDate, '見積依頼日');
    ensureOptionalDate(input.sentDate, '見積送付日');

    return this.uow.run(async (repos) => {
      const existing = ensureFound(await repos.quotations.findById(id), '見積', id);
      if (existing.salesOrderId) {
        throw new BusinessRuleViolationError('受注済みの見積は変更できません');
      }
      const nextRequestedDate =
        input.requestedDate !== undefined ? input.requestedDate : existing.requestedDate;
      const nextSentDate = input.sentDate !== undefined ? input.sentDate : existing.sentDate;
      if (nextRequestedDate && nextSentDate && nextSentDate < nextRequestedDate) {
        throw new ValidationError('見積送付日は見積依頼日以降を指定してください');
      }

      const salesRep = await normalizeOptionValue(repos, 'sales_rep', input.salesRep, '営業担当');
      const requestMethod = await normalizeOptionValue(
        repos,
        'order_channel',
        input.requestMethod,
        '見積方法',
      );

      await repos.quotations.update(
        id,
        {
          salesRep,
          requestedDate: input.requestedDate,
          requestMethod,
          sentDate: input.sentDate,
          note: normalizeText(input.note),
        },
        actor.id,
      );

      if (input.lines !== undefined) {
        const lines = await this.buildLines(repos, id, input.lines);
        await repos.quotations.replaceLines(id, lines, actor.id);
      }

      return ensureFound(await repos.quotations.findById(id), '見積', id);
    }, actor);
  }

  async convertToSalesOrder(
    id: string,
    input: ConvertQuotationInput,
    actor: Actor,
  ): Promise<SalesOrderEntity> {
    ensureOptionalDate(input.orderDate, '注文日');
    return this.uow.run(async (repos) => {
      const quotation = ensureFound(await repos.quotations.findById(id), '見積', id);
      if (quotation.salesOrderId) {
        throw new BusinessRuleViolationError('この見積は既に受注へ変換済みです');
      }

      const order = await this.salesOrderService.createOrderWith(repos, {
        customerId: quotation.customerId,
        shipToId: input.shipToId,
        salesRep: quotation.salesRep,
        orderChannel:
          (input.orderChannel !== undefined ? input.orderChannel : quotation.requestMethod) ?? 'メール',
        note: quotation.note ?? undefined,
        lines: quotation.lines.map((line) => ({
          productId: line.productId,
          quantity: line.quantity,
          orderUnit: line.orderUnit,
          pieceQty: line.pieceQty,
          productNote: line.lineNote,
        })),
      });

      const orderedDate = input.orderDate ?? todayInTokyo();
      await repos.quotations.linkSalesOrder(quotation.id, order.id, orderedDate, actor.id);
      return order;
    }, actor);
  }
}
