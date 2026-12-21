import { randomUUID } from 'node:crypto';
import {
  BusinessRuleViolationError,
  ValidationError,
} from '../domain/errors/domain.error.js';
import type { Actor } from '../domain/entities/actor.entity.js';
import type {
  CreateDirectShipmentInput,
  CreateDomesticShipmentInput,
  CreateInternationalShipmentInput,
  DomesticShipmentResult,
  ShipmentEntity,
  ShipmentLineEntity,
  UpdateShipmentInput,
  UpdateShipmentRecord,
} from '../domain/entities/shipment.entity.js';
import {
  IMPORT_APPLICATION_STATUS,
  SALES_ORDER_LINE_STATUS,
  SHIPMENT_DIRECTION,
  SHIPMENT_STATUS,
} from '../domain/entities/status.js';
import { normalizeShipmentDirection } from '../domain/entities/status-mapper.js';
import type {
  IUnitOfWork,
  RepositoryContext,
} from '../domain/repositories/unit-of-work.interface.js';
import { clampPageSize, parseOffset } from '../config/constants.js';
import { dateStringToUtcDate, isValidDateString, todayInTokyo } from '../config/date.js';
import {
  completeOrderIfPaidAndDelivered,
  ensureFound,
  ensureOptionalDate,
  ensurePositiveInteger,
  normalizeOptionValue,
  normalizeText,
  syncSalesOrderStatus,
  updateSalesOrderLinesStatus,
} from './service-support.js';
import { recalculatePurchaseOrderStatus } from './workflow-status.service.js';

/**
 * 輸送にひもづく受注明細 ID を返す。
 * - 発注にひもづく輸送（国際輸送・直送）：発注明細の salesOrderLineId。直送では輸送の受注の明細に限る。
 * - 国内配送：輸送明細の salesOrderLineId。
 */
async function findLinkedSalesOrderLineIds(
  repos: RepositoryContext,
  shipment: ShipmentEntity,
): Promise<string[]> {
  if (!shipment.purchaseOrderId) {
    return shipment.lines
      .map((line) => line.salesOrderLineId)
      .filter((id): id is string => Boolean(id));
  }
  const po = await repos.purchaseOrders.findById(shipment.purchaseOrderId);
  if (!po) {
    return [];
  }
  const ids = po.lines
    .map((line) => line.salesOrderLineId)
    .filter((id): id is string => Boolean(id));
  if (!shipment.salesOrderId) {
    return ids;
  }
  // TODO: 1 つの発注に別の受注の明細が混ざっている場合、直送ではこの受注の明細だけを進める（仕様に記載なし）。
  const orderLineIds = new Set(
    (await repos.salesOrders.findLinesByOrderId(shipment.salesOrderId)).map((line) => line.id),
  );
  return ids.filter((id) => orderLineIds.has(id));
}

/**
 * クリニックへの配達が完了している場合、上流の輸入確認・通関も完了済みである必要がある。
 * 国内配送は受注明細から発注をたどり、国際輸送・直送は配送の発注を直接参照する。
 */
async function completeImportProcedureForDeliveredShipment(
  repos: RepositoryContext,
  shipment: ShipmentEntity,
  deliveredDate: string,
  actorId: string,
): Promise<string[]> {
  const salesOrderLineIds = await findLinkedSalesOrderLineIds(repos, shipment);
  // 一部の限定的なリポジトリ実装（単体テスト等）が輸入工程を持たない場合は何もしない。
  if (typeof repos.purchaseOrders?.findByOrderLineId !== 'function'
    || typeof repos.importApplications?.findByPurchaseOrderId !== 'function'
    || typeof repos.importApplications?.updateStatus !== 'function') {
    return salesOrderLineIds;
  }
  const purchaseOrderIds = new Set<string>();
  if (shipment.purchaseOrderId) purchaseOrderIds.add(shipment.purchaseOrderId);
  for (const lineId of salesOrderLineIds) {
    const purchaseOrder = await repos.purchaseOrders.findByOrderLineId(lineId);
    if (purchaseOrder) purchaseOrderIds.add(purchaseOrder.id);
  }
  for (const purchaseOrderId of purchaseOrderIds) {
    const application = await repos.importApplications.findByPurchaseOrderId(purchaseOrderId);
    if (!application) continue;
    await repos.importApplications.updateStatus(application.id, {
      status: IMPORT_APPLICATION_STATUS.APPROVED,
      confirmedDate: application.confirmedDate ?? deliveredDate,
      mhlwStatus: '確認済（許可証受領）',
      permitReturnedDate: application.permitReturnedDate ?? deliveredDate,
      customsStatus: '通関済',
      importPermitDate: application.importPermitDate ?? deliveredDate,
    }, actorId);
  }
  return salesOrderLineIds;
}

export interface ShipmentListQuery {
  direction?: string;
  limit?: number;
  offset?: number;
}

export class ShipmentService {
  constructor(private readonly uow: IUnitOfWork) {}

  async list(query: ShipmentListQuery) {
    const limit = clampPageSize(query.limit);
    const offset = parseOffset(query.offset);
    const direction = query.direction ? normalizeShipmentDirection(query.direction) : undefined;
    const result = await this.uow.repos.shipments.list({ direction, limit, offset });
    return { ...result, limit, offset };
  }

  async getDetail(id: string): Promise<ShipmentEntity> {
    return ensureFound(await this.uow.repos.shipments.findById(id), '配送', id);
  }

  async listSchedule(query: { customerId: string; dateFrom: string; dateTo: string }) {
    if (!isValidDateString(query.dateFrom) || !isValidDateString(query.dateTo)) {
      throw new ValidationError('配送スケジュールの日付形式が不正です');
    }
    if (query.dateFrom > query.dateTo) {
      throw new ValidationError('配送スケジュールの期間が不正です');
    }
    const items = await this.uow.repos.shipments.listSchedules(
      query.customerId,
      query.dateFrom,
      query.dateTo,
    );
    return { items, customerId: query.customerId, dateFrom: query.dateFrom, dateTo: query.dateTo };
  }

  /** UC-04: 国際輸送の発送登録。同じ発注に対しては冪等に既存を返す。 */
  async registerInternationalDeparture(
    input: CreateInternationalShipmentInput,
    actor: Actor,
  ): Promise<ShipmentEntity> {
    if (!input.carrier.trim() || !input.blAwbNo.trim()) {
      throw new ValidationError('配送業者とAWB/BL番号は必須です');
    }
    if (!isValidDateString(input.shippedDate)) {
      throw new ValidationError('発送日の形式が不正です');
    }
    return this.uow.run(async (repos) => {
      const po = ensureFound(
        await repos.purchaseOrders.findById(input.purchaseOrderId),
        '発注',
        input.purchaseOrderId,
      );
      const existing = await repos.shipments.findByPurchaseOrderId(po.id);
      if (existing) {
        return existing;
      }
      const shipmentId = randomUUID();
      const shipment: ShipmentEntity = {
        id: shipmentId,
        shipmentNo: await repos.shipments.generateShipmentNo(
          SHIPMENT_DIRECTION.INTERNATIONAL,
          dateStringToUtcDate(input.shippedDate),
        ),
        direction: SHIPMENT_DIRECTION.INTERNATIONAL,
        salesOrderId: null,
        shipToId: null,
        purchaseOrderId: po.id,
        shippedDate: input.shippedDate,
        carrier: input.carrier,
        trackingNo: input.blAwbNo,
        deliveredDate: null,
        status: SHIPMENT_STATUS.SHIPPED,
        transportMode: input.transportMode ?? null,
        blAwbNo: input.blAwbNo,
        etd: input.etd ?? null,
        eta: input.eta ?? null,
        carrierBookedDate: null,
        scheduledDeliveryDate: null,
        note: null,
        isActive: true,
        lines: [],
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      const lines: ShipmentLineEntity[] = po.lines.map((line) => ({
        id: randomUUID(),
        shipmentId,
        salesOrderLineId: null,
        purchaseOrderLineId: line.id,
        lotId: null,
        quantity: line.quantity,
        isActive: true,
      }));
      await repos.shipments.save(shipment, lines);
      await recalculatePurchaseOrderStatus(repos, po.id, actor.id);

      const orderIds: string[] = [];
      for (const line of po.lines) {
        if (line.salesOrderLineId) {
          await repos.salesOrders.updateLineStatus(
            line.salesOrderLineId,
            SALES_ORDER_LINE_STATUS.IN_TRANSIT,
            actor.id,
          );
          orderIds.push(...(await repos.salesOrders.findOrderIdsByLineIds([line.salesOrderLineId])));
        }
      }
      for (const orderId of new Set(orderIds)) {
        await syncSalesOrderStatus(repos, orderId, actor.id);
      }
      return ensureFound(await repos.shipments.findById(shipmentId), '配送', shipmentId);
    }, actor);
  }

  /** UC-06: 国内出荷・FIFOロット引当 */
  async shipDomesticOrder(
    input: CreateDomesticShipmentInput,
    actor: Actor,
  ): Promise<DomesticShipmentResult> {
    if (!input.carrier.trim() || !input.trackingNo.trim()) {
      throw new ValidationError('配送業者と追跡番号は必須です');
    }
    if (!isValidDateString(input.shippedDate)) {
      throw new ValidationError('発送日の形式が不正です');
    }
    if (input.lines.length === 0) {
      throw new ValidationError('出荷明細を1件以上指定してください');
    }
    for (const line of input.lines) {
      ensurePositiveInteger(line.quantity, '出荷数量');
    }

    return this.uow.run(async (repos) => {
      const order = ensureFound(
        await repos.salesOrders.findById(input.salesOrderId),
        '受注',
        input.salesOrderId,
      );
      // AT-21: 同一受注・同一追跡番号の再送は処理済みとして返す。
      const existing = await repos.shipments.findBySalesOrderAndTracking(
        order.id,
        input.trackingNo,
      );
      if (existing) {
        return { shipment: existing, alreadyProcessed: true };
      }

      const today = todayInTokyo();
      const orderLineMap = new Map(order.lines.map((line) => [line.id, line]));
      for (const inputLine of input.lines) {
        const orderLine = orderLineMap.get(inputLine.salesOrderLineId);
        if (!orderLine) {
          throw new ValidationError(`受注明細 ${inputLine.salesOrderLineId} はこの受注に属していません`);
        }
        if (orderLine.lineStatus === SALES_ORDER_LINE_STATUS.CANCELLED) {
          throw new BusinessRuleViolationError('取消済みの明細は出荷できません');
        }
        const shippedQty = await repos.shipments.getShippedQuantityByLine(orderLine.id);
        const remaining = orderLine.quantity - Math.max(shippedQty, orderLine.shippedQuantity);
        if (inputLine.quantity > remaining) {
          throw new BusinessRuleViolationError(
            `受注数量を超える出荷はできません（残数 ${remaining}）`,
          );
        }

        const lot = ensureFound(await repos.lots.findById(inputLine.lotId), 'ロット', inputLine.lotId);
        if (lot.productId !== orderLine.productId) {
          throw new ValidationError('ロットの製品が受注明細の製品と一致しません');
        }
        if (lot.status !== '使用可') {
          throw new BusinessRuleViolationError(
            `ロット ${lot.lotNo} は「使用可」ではないため出荷できません`,
          );
        }
        if (lot.expiryDate < today) {
          throw new BusinessRuleViolationError(`使用期限切れのロットは出荷できません: ${lot.lotNo}`);
        }
        if (lot.onHandQty < inputLine.quantity) {
          throw new BusinessRuleViolationError(
            `ロット ${lot.lotNo} の在庫が不足しています（在庫 ${lot.onHandQty}）`,
          );
        }

        const fifo = await repos.lots.findAvailableLotsByProductFIFO(lot.productId, today);
        const earlierLot = fifo.find(
          (candidate) =>
            candidate.id !== lot.id &&
            candidate.expiryDate < lot.expiryDate &&
            candidate.onHandQty > 0,
        );
        if (earlierLot && !input.fifoOverrideReason?.trim()) {
          throw new BusinessRuleViolationError(
            `先入先出ではロット ${earlierLot.lotNo} を優先してください。違うロットを選ぶ場合は理由を入力してください。`,
          );
        }
      }

      const shipmentId = randomUUID();
      const lines: ShipmentLineEntity[] = input.lines.map((line) => ({
        id: randomUUID(),
        shipmentId,
        salesOrderLineId: line.salesOrderLineId,
        purchaseOrderLineId: null,
        lotId: line.lotId,
        quantity: line.quantity,
        isActive: true,
      }));
      const shipment: ShipmentEntity = {
        id: shipmentId,
        shipmentNo: await repos.shipments.generateShipmentNo(
          SHIPMENT_DIRECTION.DOMESTIC,
          dateStringToUtcDate(input.shippedDate),
        ),
        direction: SHIPMENT_DIRECTION.DOMESTIC,
        salesOrderId: order.id,
        shipToId: order.shipToId,
        purchaseOrderId: null,
        shippedDate: input.shippedDate,
        carrier: input.carrier,
        trackingNo: input.trackingNo,
        deliveredDate: null,
        status: SHIPMENT_STATUS.SHIPPED,
        transportMode: null,
        blAwbNo: null,
        etd: null,
        eta: null,
        carrierBookedDate: null,
        scheduledDeliveryDate: null,
        note: null,
        isActive: true,
        lines,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      await repos.shipments.save(shipment, lines);

      for (const [index, inputLine] of input.lines.entries()) {
        const shipmentLine = lines[index];
        if (!shipmentLine) {
          continue;
        }
        await repos.lots.updateOnHandQty(inputLine.lotId, -inputLine.quantity);
        await repos.lots.createMovement({
          lotId: inputLine.lotId,
          movementType: 'shipment',
          quantity: inputLine.quantity,
          sourceType: 'shipment_line',
          sourceId: shipmentLine.id,
          customerId: order.customerId,
          shipToId: order.shipToId,
          createdBy: actor.id,
        });
        const shippedTotal = await repos.shipments.getShippedQuantityByLine(
          inputLine.salesOrderLineId,
        );
        const orderLine = orderLineMap.get(inputLine.salesOrderLineId);
        if (orderLine && shippedTotal >= orderLine.quantity) {
          await repos.salesOrders.updateLineStatus(
            orderLine.id,
            SALES_ORDER_LINE_STATUS.SHIPPED,
            actor.id,
          );
        }
      }
      await syncSalesOrderStatus(repos, order.id, actor.id);
      const saved = ensureFound(await repos.shipments.findById(shipmentId), '配送', shipmentId);
      return { shipment: saved, alreadyProcessed: false };
    }, actor);
  }

  /** 直送（韓国メーカー → クリニックへ国際宅配）の登録。同じ発注に対しては冪等に既存を返す。 */
  async registerDirectShipment(
    input: CreateDirectShipmentInput,
    actor: Actor,
  ): Promise<ShipmentEntity> {
    ensureOptionalDate(input.carrierBookedDate, '輸送業者予約日');
    ensureOptionalDate(input.etd, '発送予定日');
    ensureOptionalDate(input.shippedDate, '発送日');
    ensureOptionalDate(input.scheduledDeliveryDate, '配達予定日');
    if (!input.carrier?.trim()) {
      throw new ValidationError('輸送業者は必須です');
    }

    return this.uow.run(async (repos) => {
      const po = ensureFound(
        await repos.purchaseOrders.findById(input.purchaseOrderId),
        '発注',
        input.purchaseOrderId,
      );
      const order = ensureFound(
        await repos.salesOrders.findById(input.salesOrderId),
        '受注',
        input.salesOrderId,
      );
      const orderLineIds = new Set(order.lines.map((line) => line.id));
      const linkedSalesOrderLineIds = po.lines
        .map((line) => line.salesOrderLineId)
        .filter((lineId): lineId is string => Boolean(lineId) && orderLineIds.has(lineId!));
      if (linkedSalesOrderLineIds.length === 0) {
        throw new ValidationError('発注と受注の組み合わせが一致しません', {
          purchaseOrderId: po.id,
          salesOrderId: order.id,
        });
      }

      const existing = await repos.shipments.findDirectByPurchaseOrderId(po.id);
      if (existing) {
        return existing;
      }

      const carrier = await normalizeOptionValue(repos, 'carrier', input.carrier, '輸送業者');
      if (!carrier) {
        throw new ValidationError('輸送業者は必須です');
      }
      const blAwbNo = normalizeText(input.blAwbNo) ?? null;
      const shippedDate = input.shippedDate ?? null;
      const numberingDate =
        shippedDate ?? input.etd ?? input.carrierBookedDate ?? todayInTokyo();

      const shipmentId = randomUUID();
      const shipment: ShipmentEntity = {
        id: shipmentId,
        shipmentNo: await repos.shipments.generateShipmentNo(
          SHIPMENT_DIRECTION.DIRECT,
          dateStringToUtcDate(numberingDate),
        ),
        direction: SHIPMENT_DIRECTION.DIRECT,
        salesOrderId: order.id,
        shipToId: order.shipToId,
        purchaseOrderId: po.id,
        shippedDate,
        carrier,
        trackingNo: blAwbNo,
        deliveredDate: null,
        status: shippedDate ? SHIPMENT_STATUS.SHIPPED : SHIPMENT_STATUS.PREPARING,
        transportMode: null,
        blAwbNo,
        etd: input.etd ?? null,
        eta: null,
        carrierBookedDate: input.carrierBookedDate ?? null,
        scheduledDeliveryDate: input.scheduledDeliveryDate ?? null,
        note: normalizeText(input.note) ?? null,
        isActive: true,
        lines: [],
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      // DB 制約 shipment_lines_one_source のため、明細は発注明細ごとに作り salesOrderLineId は入れない。
      const lines: ShipmentLineEntity[] = po.lines.map((line) => ({
        id: randomUUID(),
        shipmentId,
        salesOrderLineId: null,
        purchaseOrderLineId: line.id,
        lotId: null,
        quantity: line.quantity,
        isActive: true,
      }));
      await repos.shipments.save(shipment, lines);
      await recalculatePurchaseOrderStatus(repos, po.id, actor.id);

      if (shippedDate) {
        await updateSalesOrderLinesStatus(
          repos,
          linkedSalesOrderLineIds,
          SALES_ORDER_LINE_STATUS.IN_TRANSIT,
          actor.id,
        );
      }
      return ensureFound(await repos.shipments.findById(shipmentId), '配送', shipmentId);
    }, actor);
  }

  /** 輸送情報の部分更新（undefined は変更しない、null は空にする）。 */
  async updateShipment(
    id: string,
    input: UpdateShipmentInput,
    actor: Actor,
  ): Promise<ShipmentEntity> {
    ensureOptionalDate(input.carrierBookedDate, '輸送業者予約日');
    ensureOptionalDate(input.etd, '発送予定日');
    ensureOptionalDate(input.shippedDate, '発送日');
    ensureOptionalDate(input.scheduledDeliveryDate, '配達予定日');

    return this.uow.run(async (repos) => {
      const shipment = ensureFound(await repos.shipments.findById(id), '配送', id);
      const record: UpdateShipmentRecord = {
        carrierBookedDate: input.carrierBookedDate,
        etd: input.etd,
        shippedDate: input.shippedDate,
        scheduledDeliveryDate: input.scheduledDeliveryDate,
        note: normalizeText(input.note),
      };

      if (input.carrier !== undefined) {
        if (shipment.direction === SHIPMENT_DIRECTION.DIRECT) {
          const carrier = await normalizeOptionValue(repos, 'carrier', input.carrier, '輸送業者');
          if (!carrier) {
            throw new ValidationError('直送では輸送業者は必須です');
          }
          record.carrier = carrier;
        } else {
          // 国内配送の業者（ヤマト運輸など）は選択肢に無いため、直送以外は自由入力のまま保存する。
          record.carrier = normalizeText(input.carrier);
        }
      }

      if (input.blAwbNo !== undefined) {
        const blAwbNo = normalizeText(input.blAwbNo);
        record.blAwbNo = blAwbNo;
        if (shipment.direction !== SHIPMENT_DIRECTION.DOMESTIC) {
          // 国際輸送・直送では登録時と同じく追跡番号 = AWB 番号
          record.trackingNo = blAwbNo;
        }
      }
      if (input.trackingNo !== undefined) {
        record.trackingNo = normalizeText(input.trackingNo);
      }

      const becameShipped =
        input.shippedDate !== undefined &&
        input.shippedDate !== null &&
        shipment.shippedDate === null &&
        shipment.status === SHIPMENT_STATUS.PREPARING;
      if (becameShipped) {
        record.status = SHIPMENT_STATUS.SHIPPED;
      }
      // TODO: 発送日を空に戻した場合の状態（発送済 → 準備中）の扱いは仕様に記載なし。状態は変更しない。

      await repos.shipments.update(id, record, actor.id);
      if (shipment.purchaseOrderId && input.shippedDate !== undefined) {
        await recalculatePurchaseOrderStatus(repos, shipment.purchaseOrderId, actor.id);
      }

      if (becameShipped) {
        const lineIds = await findLinkedSalesOrderLineIds(repos, shipment);
        await updateSalesOrderLinesStatus(
          repos,
          lineIds,
          SALES_ORDER_LINE_STATUS.IN_TRANSIT,
          actor.id,
        );
      }
      return ensureFound(await repos.shipments.findById(id), '配送', id);
    }, actor);
  }

  /** 納品日の記録 */
  async markDelivered(id: string, deliveredDate: string, actor: Actor): Promise<ShipmentEntity> {
    if (!isValidDateString(deliveredDate)) {
      throw new ValidationError('納品日の形式が不正です');
    }
    return this.uow.run(async (repos) => {
      const shipment = ensureFound(await repos.shipments.findById(id), '配送', id);
      if (shipment.deliveredDate) {
        return shipment;
      }
      await repos.shipments.markDelivered(id, deliveredDate, actor.id);

      const linkedLineIds = await completeImportProcedureForDeliveredShipment(
        repos,
        shipment,
        deliveredDate,
        actor.id,
      );

      if (shipment.direction === SHIPMENT_DIRECTION.DIRECT) {
        await updateSalesOrderLinesStatus(
          repos,
          linkedLineIds,
          SALES_ORDER_LINE_STATUS.SHIPPED,
          actor.id,
        );
      }
      const relatedOrderIds = new Set(
        await repos.salesOrders.findOrderIdsByLineIds(linkedLineIds),
      );
      if (shipment.salesOrderId) relatedOrderIds.add(shipment.salesOrderId);
      for (const salesOrderId of relatedOrderIds) {
        await completeOrderIfPaidAndDelivered(repos, salesOrderId, actor.id);
      }
      return ensureFound(await repos.shipments.findById(id), '配送', id);
    }, actor);
  }

  async correctDeliveredDate(
    id: string,
    input: { deliveredDate: string; reason: string },
    actor: Actor,
  ): Promise<ShipmentEntity> {
    if (!isValidDateString(input.deliveredDate)) {
      throw new ValidationError('納品日の形式が不正です');
    }
    const reason = input.reason.trim();
    if (!reason) throw new ValidationError('訂正理由を入力してください');
    return this.uow.run(async (repos) => {
      const shipment = ensureFound(await repos.shipments.findById(id), '配送', id);
      if (!shipment.deliveredDate) {
        throw new BusinessRuleViolationError('未配達の配送は配達完了から登録してください');
      }
      if (shipment.deliveredDate === input.deliveredDate) return shipment;
      await repos.shipments.markDelivered(id, input.deliveredDate, actor.id);
      await repos.auditLogs.save({
        tableName: 'shipment_delivery_date_corrections',
        recordId: id,
        action: 'INSERT',
        newData: { previousDate: shipment.deliveredDate, deliveredDate: input.deliveredDate, reason },
      }, actor.id);
      return ensureFound(await repos.shipments.findById(id), '配送', id);
    }, actor);
  }
}
