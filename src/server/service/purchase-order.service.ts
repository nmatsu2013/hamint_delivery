import { randomUUID } from 'node:crypto';
import {
  BusinessRuleViolationError,
  ValidationError,
} from '../domain/errors/domain.error.js';
import type { Actor } from '../domain/entities/actor.entity.js';
import type {
  CancelPurchaseOrderInput,
  CreatePurchaseOrderInput,
  PurchaseOrderEntity,
  PurchaseOrderLineEntity,
  UpdatePurchaseOrderManagementInput,
  UpdatePurchaseOrderInput,
} from '../domain/entities/purchase-order.entity.js';
import { SALES_ORDER_LINE_STATUS, PURCHASE_ORDER_STATUS, PAYMENT_STATUS } from '../domain/entities/status.js';
import { normalizePurchaseOrderStatus } from '../domain/entities/status-mapper.js';
import type { IUnitOfWork } from '../domain/repositories/unit-of-work.interface.js';
import { clampPageSize, parseOffset } from '../config/constants.js';
import { isValidDateString, todayAsUtcDate, todayInTokyo } from '../config/date.js';
import {
  ensureFound,
  ensureOptionalDate,
  normalizeOptionValue,
  syncSalesOrderStatus,
} from './service-support.js';

export interface PurchaseOrderListQuery {
  status?: string;
  customerId?: string;
  orderDateFrom?: string;
  orderDateTo?: string;
  limit?: number;
  offset?: number;
}

export class PurchaseOrderService {
  constructor(private readonly uow: IUnitOfWork) {}

  async list(query: PurchaseOrderListQuery) {
    const limit = clampPageSize(query.limit);
    const offset = parseOffset(query.offset);
    const status = query.status ? normalizePurchaseOrderStatus(query.status) : undefined;
    const result = await this.uow.repos.purchaseOrders.list({
      status,
      customerId: query.customerId,
      orderDateFrom: query.orderDateFrom,
      orderDateTo: query.orderDateTo,
      limit,
      offset,
    });
    return { ...result, limit, offset };
  }

  async getDetail(id: string): Promise<PurchaseOrderEntity> {
    return ensureFound(await this.uow.repos.purchaseOrders.findById(id), '発注', id);
  }

  async findByPoNo(poNo: string): Promise<PurchaseOrderEntity> {
    return ensureFound(await this.uow.repos.purchaseOrders.findByPoNo(poNo), '発注', poNo);
  }

  async delete(id: string, actor: Actor): Promise<void> {
    await this.uow.run(async (repos) => {
      const purchaseOrder = ensureFound(await repos.purchaseOrders.findById(id), '発注', id);
      if (purchaseOrder.status !== PURCHASE_ORDER_STATUS.ORDERED) {
        throw new BusinessRuleViolationError('輸入・入荷処理が進んでいる発注は削除できません');
      }
      if (await repos.purchaseOrders.hasActiveDownstream(id)) {
        throw new BusinessRuleViolationError('輸入・配送・入荷データが登録されている発注は削除できません');
      }

      const salesOrderLineIds = purchaseOrder.lines
        .map((line) => line.salesOrderLineId)
        .filter((lineId): lineId is string => Boolean(lineId));
      const salesOrderLines = await repos.salesOrders.findLinesByIds(salesOrderLineIds);
      if (salesOrderLines.some((line) => line.lineStatus !== SALES_ORDER_LINE_STATUS.ORDERED)) {
        throw new BusinessRuleViolationError('後続処理が進んでいる発注明細は削除できません');
      }
      const salesOrderIds = await repos.salesOrders.findOrderIdsByLineIds(salesOrderLineIds);

      await repos.purchaseOrders.delete(id, actor.id);
      for (const line of salesOrderLines) {
        await repos.salesOrders.updateLineStatus(line.id, SALES_ORDER_LINE_STATUS.RECEIVED, actor.id);
      }
      for (const salesOrderId of new Set(salesOrderIds)) {
        await syncSalesOrderStatus(repos, salesOrderId, actor.id);
      }
    }, actor);
  }

  /** UC-03: 受注明細から仕入先ごとに発注を作成・確定する。 */
  async createAndConfirmPo(
    input: CreatePurchaseOrderInput,
    actor: Actor,
  ): Promise<PurchaseOrderEntity[]> {
    if (input.salesOrderLineIds.length === 0) {
      throw new ValidationError('発注対象の受注明細を1件以上指定してください');
    }
    if (input.scheduledShipDate && !isValidDateString(input.scheduledShipDate)) {
      throw new ValidationError('納期予定日（発送予定日）の形式が不正です');
    }

    return this.uow.run(async (repos) => {
      const lines = await repos.salesOrders.findLinesByIds(input.salesOrderLineIds);
      if (lines.length !== new Set(input.salesOrderLineIds).size) {
        throw new ValidationError('存在しない受注明細が含まれています');
      }
      for (const line of lines) {
        if (line.orderLineType && line.orderLineType !== 'product') {
          throw new BusinessRuleViolationError('送料・値引き明細は発注対象にできません');
        }
        if (line.lineStatus !== SALES_ORDER_LINE_STATUS.RECEIVED) {
          throw new BusinessRuleViolationError(
            `受注明細 ${line.id} は「受付」ではないため発注できません`,
          );
        }
        const existing = await repos.purchaseOrders.findByOrderLineId(line.id);
        if (existing) {
          throw new BusinessRuleViolationError(
            `受注明細 ${line.id} は既に発注 ${existing.poNo} に紐づいています`,
          );
        }
        if (!line.supplierId) {
          throw new ValidationError(`製品 ${line.productId} の仕入先が設定されていません`);
        }
      }

      const orderIds = await repos.salesOrders.findOrderIdsByLineIds(input.salesOrderLineIds);
      for (const orderId of orderIds) {
        const order=ensureFound(await repos.salesOrders.findById(orderId),'受注',orderId);
        const customer=ensureFound(await repos.customers.findById(order.customerId),'顧客',order.customerId);
        const invoices=await repos.invoices.findBySalesOrderId(orderId);
        const allowed=invoices.length>0 && invoices.every((invoice)=>
          [PAYMENT_STATUS.HOLD_INFO_REQUIRED,PAYMENT_STATUS.HOLD_NORMAL,PAYMENT_STATUS.PAID].includes(invoice.paymentStatus as any));
        if(!allowed && customer.billingCycle!=='monthly' && !input.prepaymentOverride?.reason.trim()){
          throw new BusinessRuleViolationError('入金状態が未入金のため発注できません');
        }
        if(!allowed && customer.billingCycle!=='monthly' && input.prepaymentOverride){
          await repos.orderStatusNotes.create({id:randomUUID(),salesOrderId:orderId,notedOn:todayInTokyo(),
            content:input.prepaymentOverride.reason.trim(),tag:'入金前発注'},actor.id);
        }
      }

      const today = todayInTokyo();
      const groups = new Map<string, typeof lines>();
      for (const line of lines) {
        const supplierId = line.supplierId as string;
        const group = groups.get(supplierId) ?? [];
        group.push(line);
        groups.set(supplierId, group);
      }

      const created: PurchaseOrderEntity[] = [];
      for (const [supplierId, groupLines] of groups) {
        const poId = randomUUID();
        const poLines: PurchaseOrderLineEntity[] = [];
        let currency = '';
        let totalAmount = 0;
        for (const line of groupLines) {
          const supplierPrice = await repos.prices.resolveSupplierCost(line.productId, today);
          if (!supplierPrice) {
            throw new BusinessRuleViolationError(
              `製品 ${line.productId} の有効な仕入価格が設定されていません`,
            );
          }
          if (currency && currency !== supplierPrice.currency) {
            throw new BusinessRuleViolationError(
              '同一仕入先の発注で通貨が混在しています。発注を分けてください。',
            );
          }
          currency = supplierPrice.currency;
          totalAmount += line.quantity * supplierPrice.cost;
          poLines.push({
            id: randomUUID(),
            purchaseOrderId: poId,
            productId: line.productId,
            productCode: line.productCode,
            productName: line.productName,
            modelNo: line.modelNo,
            quantity: line.quantity,
            unitCost: supplierPrice.cost,
            currency: supplierPrice.currency,
            salesOrderLineId: line.id,
            appliedHsCode: null,
            dutyRate: null,
            dutyAmount: null,
            dutyCurrency: 'JPY',
            receivedDate: null,
            inspectorId: null,
            goodQty: null,
            defectQty: null,
            damagedQty: null,
            claimStatus: null,
            claimNote: null,
            isActive: true,
          });
        }

        const po: PurchaseOrderEntity = {
          id: poId,
          poNo: await repos.purchaseOrders.generatePoNo(todayAsUtcDate()),
          supplierId,
          orderedDate: today,
          promisedDate: input.scheduledShipDate ?? null,
          scheduledShipDate: input.scheduledShipDate ?? null,
          confirmedShipDate: null,
          currency: currency || 'JPY',
          totalAmount,
          status: PURCHASE_ORDER_STATUS.ORDERED,
          note: input.note ?? null,
          boxStatus: null,
          packingListStatus: null,
          payoneerSubmittedDate: null,
          isActive: true,
          lines: poLines,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };
        await repos.purchaseOrders.save(po);
        for (const line of groupLines) {
          await repos.salesOrders.updateLineStatus(
            line.id,
            SALES_ORDER_LINE_STATUS.ORDERED,
            actor.id,
          );
        }
        created.push(ensureFound(await repos.purchaseOrders.findById(poId), '発注', poId));
      }

      for (const orderId of orderIds) {
        await syncSalesOrderStatus(repos, orderId, actor.id);
      }
      return created;
    }, actor);
  }

  async updateManagement(
    id: string,
    input: UpdatePurchaseOrderManagementInput,
    actor: Actor,
  ): Promise<PurchaseOrderEntity> {
    ensureOptionalDate(input.payoneerSubmittedDate, 'payoneer提出日');
    return this.uow.run(async (repos) => {
      ensureFound(await repos.purchaseOrders.findById(id), '発注', id);
      const boxStatus = await normalizeOptionValue(repos, 'presence', input.boxStatus, '箱');
      const packingListStatus = await normalizeOptionValue(
        repos,
        'presence',
        input.packingListStatus,
        'PL',
      );
      await repos.purchaseOrders.updateManagement(
        id,
        {
          boxStatus,
          packingListStatus,
          payoneerSubmittedDate: input.payoneerSubmittedDate,
        },
        actor.id,
      );
      return ensureFound(await repos.purchaseOrders.findById(id), '発注', id);
    }, actor);
  }

  async update(id: string, input: UpdatePurchaseOrderInput, actor: Actor): Promise<PurchaseOrderEntity> {
    if (!isValidDateString(input.orderedDate)) throw new ValidationError('発注日の形式が不正です');
    ensureOptionalDate(input.scheduledShipDate, '納期予定日（発送予定日）');
    ensureOptionalDate(input.confirmedShipDate, '納期確定日（発送確定日）');
    ensureOptionalDate(input.payoneerSubmittedDate, 'Payoneer提出日');
    if (input.confirmedShipDate && input.confirmedShipDate < input.orderedDate) {
      throw new ValidationError('納期確定日は発注日以降を指定してください');
    }
    if (!/^[A-Z]{3}$/.test(input.currency)) throw new ValidationError('通貨の形式が不正です');
    return this.uow.run(async (repos) => {
      const current = ensureFound(await repos.purchaseOrders.findById(id), '発注', id);
      if (!await repos.purchaseOrders.supplierExists(input.supplierId)) {
        throw new ValidationError('指定した仕入先が存在しません');
      }
      const currentLineIds = new Set(current.lines.map((line) => line.id));
      const inputLineIds = new Set(input.lines.map((line) => line.id));
      if (input.lines.length !== current.lines.length || inputLineIds.size !== input.lines.length ||
          input.lines.some((line) => !currentLineIds.has(line.id))) {
        throw new ValidationError('発注明細の構成は変更できません');
      }
      if (input.lines.some((line) => !Number.isInteger(line.quantity) || line.quantity <= 0)) {
        throw new ValidationError('数量は1以上の整数で入力してください');
      }
      if (input.lines.some((line) => !Number.isFinite(line.unitCost) || line.unitCost < 0)) {
        throw new ValidationError('仕入単価は0以上で入力してください');
      }
      const newLineIds = [...new Set(input.newSalesOrderLineIds ?? [])];
      const newPurchaseOrderLines: PurchaseOrderLineEntity[] = [];
      let affectedOrderIds: string[] = [];
      if (newLineIds.length > 0) {
        if (current.status === PURCHASE_ORDER_STATUS.CANCELLED || current.status === PURCHASE_ORDER_STATUS.RECEIVED) {
          throw new BusinessRuleViolationError('取消済み・入荷完了の発注には製品を追加できません');
        }
        if (await repos.purchaseOrders.hasActiveDownstream(id)) {
          throw new BusinessRuleViolationError('輸入・配送・入荷データが登録されている発注には製品を追加できません');
        }
        const salesOrderLines = await repos.salesOrders.findLinesByIds(newLineIds);
        if (salesOrderLines.length !== newLineIds.length) {
          throw new ValidationError('存在しない受注明細が含まれています');
        }
        const currentSalesLineIds = current.lines
          .map((line) => line.salesOrderLineId)
          .filter((lineId): lineId is string => Boolean(lineId));
        const currentOrderIds = new Set(await repos.salesOrders.findOrderIdsByLineIds(currentSalesLineIds));
        affectedOrderIds = await repos.salesOrders.findOrderIdsByLineIds(newLineIds);
        if (affectedOrderIds.some((orderId) => !currentOrderIds.has(orderId))) {
          throw new BusinessRuleViolationError('同じ受注の製品だけを既存発注へ追加できます');
        }
        for (const line of salesOrderLines) {
          if (line.orderLineType && line.orderLineType !== 'product') {
            throw new BusinessRuleViolationError('送料・値引き明細は発注対象にできません');
          }
          if (line.lineStatus !== SALES_ORDER_LINE_STATUS.RECEIVED) {
            throw new BusinessRuleViolationError(`受注明細 ${line.id} は「受付」ではないため追加できません`);
          }
          if (await repos.purchaseOrders.findByOrderLineId(line.id)) {
            throw new BusinessRuleViolationError(`受注明細 ${line.id} は既に別の発注に紐づいています`);
          }
          if (line.supplierId !== input.supplierId) {
            throw new BusinessRuleViolationError('既存発注と同じ仕入先の製品だけを追加できます');
          }
          const supplierPrice = await repos.prices.resolveSupplierCost(line.productId, input.orderedDate);
          if (!supplierPrice) {
            throw new BusinessRuleViolationError(`製品 ${line.productId} の有効な仕入価格が設定されていません`);
          }
          if (supplierPrice.currency !== input.currency) {
            throw new BusinessRuleViolationError('既存発注と同じ通貨の製品だけを追加できます');
          }
          newPurchaseOrderLines.push({
            id: randomUUID(), purchaseOrderId: id, productId: line.productId,
            productCode: line.productCode, productName: line.productName, modelNo: line.modelNo,
            quantity: line.quantity, unitCost: supplierPrice.cost, currency: supplierPrice.currency,
            salesOrderLineId: line.id, appliedHsCode: null, dutyRate: null, dutyAmount: null,
            dutyCurrency: 'JPY', receivedDate: null, inspectorId: null, goodQty: null,
            defectQty: null, damagedQty: null, claimStatus: null, claimNote: null, isActive: true,
          });
        }
      }
      const boxStatus = await normalizeOptionValue(repos, 'presence', input.boxStatus, '箱');
      const packingListStatus = await normalizeOptionValue(repos, 'presence', input.packingListStatus, 'PL');
      // status は状態導出で決まるため、編集APIでは変更しない（GAP-05）。
      await repos.purchaseOrders.updateEditable(id, {
        ...input,
        boxStatus: boxStatus ?? null,
        packingListStatus: packingListStatus ?? null,
      }, actor.id);
      if (newPurchaseOrderLines.length > 0) {
        await repos.purchaseOrders.addLines(id, newPurchaseOrderLines, actor.id);
        for (const line of newPurchaseOrderLines) {
          await repos.salesOrders.updateLineStatus(
            line.salesOrderLineId as string,
            SALES_ORDER_LINE_STATUS.ORDERED,
            actor.id,
          );
        }
        for (const orderId of new Set(affectedOrderIds)) {
          await syncSalesOrderStatus(repos, orderId, actor.id);
        }
      }
      return ensureFound(await repos.purchaseOrders.findById(id), '発注', id);
    }, actor);
  }

  /** 発注取消は汎用編集から分離し、理由を必須にする（GAP-05）。 */
  async cancel(
    id: string,
    input: CancelPurchaseOrderInput,
    actor: Actor,
  ): Promise<PurchaseOrderEntity> {
    const reason = input.reason?.trim();
    if (!reason) {
      throw new ValidationError('取消理由を入力してください', { reason: '必須' });
    }
    return this.uow.run(async (repos) => {
      const current = ensureFound(await repos.purchaseOrders.findById(id), '発注', id);
      if (current.status === PURCHASE_ORDER_STATUS.CANCELLED) {
        return current;
      }
      await repos.purchaseOrders.cancel(id, reason, actor.id);
      return ensureFound(await repos.purchaseOrders.findById(id), '発注', id);
    }, actor);
  }
}
