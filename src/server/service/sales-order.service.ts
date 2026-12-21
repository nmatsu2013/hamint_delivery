import { randomUUID } from 'node:crypto';
import {
  BusinessRuleViolationError,
  IdempotencyKeyReusedError,
  ValidationError,
} from '../domain/errors/domain.error.js';
import type { Actor } from '../domain/entities/actor.entity.js';
import type {
  CreateSalesOrderInput,
  SalesOrderEntity,
  SalesOrderLineEntity,
  SaveSalesOrderLineInput,
  CancelSalesOrderLinesInput,
  UpdateSalesOrderManagementInput,
} from '../domain/entities/sales-order.entity.js';
import type {
  CreateOrderStatusNoteInput,
  OrderStatusNoteEntity,
} from '../domain/entities/order-status-note.entity.js';
import { calculateTotalAmount } from '../domain/entities/sales-order.entity.js';
import { SALES_ORDER_LINE_STATUS } from '../domain/entities/status.js';
import { normalizeSalesOrderStatus } from '../domain/entities/status-mapper.js';
import type {
  IUnitOfWork,
  RepositoryContext,
} from '../domain/repositories/unit-of-work.interface.js';
import type { PurchaseOrderEntity } from '../domain/entities/purchase-order.entity.js';
import type { ImportApplicationEntity } from '../domain/entities/import-application.entity.js';
import type { ShipmentEntity } from '../domain/entities/shipment.entity.js';
import type { InvoiceEntity } from '../domain/entities/invoice.entity.js';
import type { AuditLogEntity } from '../domain/entities/audit-log.entity.js';
import { isValidDateString, todayAsUtcDate, todayInTokyo } from '../config/date.js';
import { clampPageSize, parseOffset } from '../config/constants.js';
import {
  ensureFound,
  ensureNonNegativeInteger,
  ensurePositiveInteger,
  normalizeOptionValue,
  normalizeText,
  syncSalesOrderStatus,
} from './service-support.js';
import { PriceService } from './price.service.js';
import { hashIdempotencyPayload, isUniqueViolation } from './idempotency.js';
import type {
  SalesOrderIdempotencyInput,
  SalesOrderIdempotencyRecord,
} from '../domain/repositories/sales-order.repository.interface.js';

export interface CreateSalesOrderResult {
  order: SalesOrderEntity;
  /** falseのときは同じIdempotency-Keyで作成済みの受注を返している */
  created: boolean;
}

export interface SalesOrderListQuery {
  customer?: string;
  customerId?: string;
  productId?: string;
  requestedDate?: string;
  status?: string;
  orderDateFrom?: string;
  orderDateTo?: string;
  purchaseOrderDate?: string;
  arrivalDate?: string;
  receivedDate?: string;
  search?: string;
  limit?: number;
  offset?: number;
}

export interface SalesOrderListResult {
  items: Awaited<ReturnType<IUnitOfWork['repos']['salesOrders']['list']>>['items'];
  total: number;
  limit: number;
  offset: number;
}

export interface ProgressStep {
  key: string;
  label: string;
  completed: boolean;
  completedAt: string | null;
  /** 直送のときの入庫・検品など、この受注では通らないステップ */
  skipped?: boolean;
}

export interface SalesOrderFullDetail {
  order: SalesOrderEntity;
  purchaseOrders: PurchaseOrderEntity[];
  importApplications: ImportApplicationEntity[];
  shipments: ShipmentEntity[];
  invoices: InvoiceEntity[];
  notes: OrderStatusNoteEntity[];
  progress: ProgressStep[];
}

export class SalesOrderService {
  private readonly priceService: PriceService;

  constructor(private readonly uow: IUnitOfWork) {
    this.priceService = new PriceService(uow);
  }

  async list(query: SalesOrderListQuery): Promise<SalesOrderListResult> {
    const limit = clampPageSize(query.limit);
    const offset = parseOffset(query.offset);
    if (query.orderDateFrom && query.orderDateTo && query.orderDateFrom > query.orderDateTo) {
      throw new ValidationError('受注日の開始日は終了日以前を指定してください');
    }
    const status = query.status ? normalizeSalesOrderStatus(query.status) : undefined;
    const result = await this.uow.repos.salesOrders.list({
      customer: query.customer?.trim() || undefined,
      customerId: query.customerId,
      productId: query.productId,
      requestedDate: query.requestedDate,
      status,
      orderDateFrom: query.orderDateFrom,
      orderDateTo: query.orderDateTo,
      purchaseOrderDate: query.purchaseOrderDate,
      arrivalDate: query.arrivalDate,
      receivedDate: query.receivedDate,
      search: query.search?.trim() || undefined,
      limit,
      offset,
    });
    return { ...result, limit, offset };
  }

  async getDetail(id: string): Promise<SalesOrderEntity> {
    return ensureFound(await this.uow.repos.salesOrders.findById(id), '受注', id);
  }

  /** 受注明細画面用：関連する発注・輸入申請・配送・請求と進捗を返す。 */
  async getFullDetail(id: string): Promise<SalesOrderFullDetail> {
    const repos = this.uow.repos;
    const order = await this.getDetail(id);

    const purchaseOrders: PurchaseOrderEntity[] = [];
    for (const line of order.lines) {
      const po = await repos.purchaseOrders.findByOrderLineId(line.id);
      if (po && !purchaseOrders.some((existing) => existing.id === po.id)) {
        purchaseOrders.push(po);
      }
    }

    const importApplications: ImportApplicationEntity[] = [];
    for (const po of purchaseOrders) {
      const application = await repos.importApplications.findByPurchaseOrderId(po.id);
      if (application) {
        importApplications.push(application);
      }
    }

    const shipments = await repos.shipments.findBySalesOrderId(order.id);
    // 国際輸送は sales_order_id を持たず発注に紐づくため、発注経由でも集約する。
    for (const purchaseOrder of purchaseOrders) {
      const shipment = await repos.shipments.findByPurchaseOrderId(purchaseOrder.id);
      if (shipment && !shipments.some((existing) => existing.id === shipment.id)) {
        shipments.push(shipment);
      }
    }
    const invoices = await repos.invoices.findBySalesOrderId(order.id);

    const notes = await repos.orderStatusNotes.listBySalesOrderId(order.id);

    const customer=ensureFound(await repos.customers.findById(order.customerId),'顧客',order.customerId);
    const monthly=customer.billingCycle==='monthly';
    const hasInvoice=invoices.length>0;
    const invoicePaymentReached=invoices.length>0&&invoices.every((invoice)=>
      ['hold_info_required','hold_normal','paid'].includes(invoice.paymentStatus)
      || invoice.status==='入金済'
      || (invoice.payments.length>0&&invoice.unpaidAmount<=0));
    // 一覧・基本情報で集計済みの請求状態も参照し、旧データや月締め請求でも
    // 「入金済み」なのに進捗だけ未完了になる不整合を防ぐ。
    const paymentReached=order.paymentStatus==='入金保留'
      || order.paymentStatus==='入金済み'
      || invoicePaymentReached;
    const onHold=invoices.some((invoice)=>invoice.paymentStatus.startsWith('hold_'));
    const delivered=shipments.find((shipment)=>shipment.deliveredDate!==null);
    // 最終配達が完了していれば、業務上その前段の輸入確認・通関も完了済みとして扱う。
    // 配送済みなのに途中工程だけ未完了になる表示上の逆転を防ぐ。
    const procedureDone=Boolean(delivered)||(importApplications.length>0&&importApplications.every((application)=>
      application.mhlwStatus==='確認済（許可証受領）'&&application.customsStatus==='通関済'));
    const progress:ProgressStep[]=[
      {key:'order',label:'受注',completed:true,completedAt:order.orderDate},
      {key:'billing',label:'請求',completed:(monthly&&!hasInvoice)||order.paymentStatus!=='未請求'||invoices.some((invoice)=>invoice.sentDate!==null),completedAt:invoices.find((invoice)=>invoice.sentDate)?.sentDate??null,skipped:monthly&&!hasInvoice},
      {key:'payment',label:onHold?'入金（保留）':'入金',completed:(monthly&&!hasInvoice)||paymentReached,completedAt:invoices.find((invoice)=>invoice.paymentNotifiedDate)?.paymentNotifiedDate??invoices.flatMap((invoice)=>invoice.payments).sort((a,b)=>b.paidDate.localeCompare(a.paidDate))[0]?.paidDate??null,skipped:monthly&&!hasInvoice},
      {key:'purchase',label:'発注',completed:purchaseOrders.some((po)=>po.status!=='下書き'),completedAt:purchaseOrders.find((po)=>po.status!=='下書き')?.orderedDate??null},
      {key:'carrier_booking',label:'輸送業者予約',completed:importApplications.some((application)=>application.carrierBookedDate!==null)||shipments.some((shipment)=>shipment.carrierBookedDate!==null),completedAt:importApplications.find((application)=>application.carrierBookedDate)?.carrierBookedDate??shipments.find((shipment)=>shipment.carrierBookedDate)?.carrierBookedDate??null},
      {key:'import',label:'輸入確認・通関',completed:procedureDone,completedAt:importApplications.find((application)=>application.importPermitDate)?.importPermitDate??delivered?.deliveredDate??null},
      {key:'delivery',label:'配達',completed:Boolean(delivered),completedAt:delivered?.deliveredDate??null},
    ];

    return { order, purchaseOrders, importApplications, shipments, invoices, notes, progress };
  }

  async getHistory(id: string): Promise<{ items: AuditLogEntity[] }> {
    const detail = await this.getFullDetail(id);
    const recordIds = new Set<string>([detail.order.id]);
    for (const line of detail.order.lines) recordIds.add(line.id);
    for (const po of detail.purchaseOrders) {
      recordIds.add(po.id);
      for (const line of po.lines) recordIds.add(line.id);
    }
    for (const application of detail.importApplications) {
      recordIds.add(application.id);
      for (const document of application.documents) recordIds.add(document.id);
    }
    for (const shipment of detail.shipments) {
      recordIds.add(shipment.id);
      for (const line of shipment.lines) recordIds.add(line.id);
    }
    for (const invoice of detail.invoices) {
      recordIds.add(invoice.id);
      for (const line of invoice.lines) recordIds.add(line.id);
      for (const payment of invoice.payments) recordIds.add(payment.id);
    }
    const pages = await Promise.all([...recordIds].map((recordId) =>
      this.uow.repos.auditLogs.list({ recordId, limit: 200, offset: 0 })));
    const unique = new Map<string, AuditLogEntity>();
    for (const item of pages.flatMap((page) => page.items)) unique.set(item.id, item);
    return {
      items: [...unique.values()]
        .filter((item) => item.userId !== null)
        .sort((left, right) => right.createdAt.localeCompare(left.createdAt))
        .slice(0, 500),
    };
  }

  /**
   * UC-02: 受注登録。
   * Idempotency-Keyが指定された場合、同じactor/キー/内容の再送では既存受注を返す。
   */
  async createOrder(
    input: CreateSalesOrderInput,
    actor: Actor,
    idempotencyKey?: string,
  ): Promise<CreateSalesOrderResult> {
    if (!idempotencyKey) {
      const order = await this.uow.run((repos) => this.createOrderWith(repos, input), actor);
      return { order, created: true };
    }

    const requestHash = hashIdempotencyPayload(input);
    const existing = await this.uow.repos.salesOrders.findByIdempotency(actor.id, idempotencyKey);
    if (existing) {
      return { order: await this.loadIdempotentOrder(existing, requestHash), created: false };
    }

    try {
      const order = await this.uow.run(
        (repos) =>
          this.createOrderWith(repos, input, {
            actorId: actor.id,
            key: idempotencyKey,
            requestHash,
          }),
        actor,
      );
      return { order, created: true };
    } catch (error) {
      // 同時送信でunique制約に衝突した場合は、同じactor/キーの受注を再取得する。
      if (isUniqueViolation(error)) {
        const raced = await this.uow.repos.salesOrders.findByIdempotency(actor.id, idempotencyKey);
        if (raced) {
          return { order: await this.loadIdempotentOrder(raced, requestHash), created: false };
        }
      }
      throw error;
    }
  }

  private async loadIdempotentOrder(
    record: SalesOrderIdempotencyRecord,
    requestHash: string,
  ): Promise<SalesOrderEntity> {
    if (record.requestHash !== requestHash) {
      throw new IdempotencyKeyReusedError();
    }
    return ensureFound(await this.uow.repos.salesOrders.findById(record.orderId), '受注', record.orderId);
  }

  /**
   * 受注作成の本体。トランザクション（uow.run）の中から呼ぶ。
   * 見積からの変換など、他のサービスから同じトランザクションで受注を作るときにも使う。
   */
  async createOrderWith(
    repos: RepositoryContext,
    input: CreateSalesOrderInput,
    idempotency?: SalesOrderIdempotencyInput,
  ): Promise<SalesOrderEntity> {
    if (!input.orderChannel) {
      throw new ValidationError('受注方法を選んでください');
    }
    if (input.lines.length === 0) {
      throw new ValidationError('明細を1件以上入力してください');
    }
    for (const line of input.lines) {
      ensurePositiveInteger(line.quantity, '数量');
      if (line.pieceQty !== undefined && line.pieceQty !== null) {
        ensureNonNegativeInteger(line.pieceQty, '本数');
      }
    }
    const customerRequestNote = input.customerRequestNote?.trim() || null;
    if (customerRequestNote && customerRequestNote.length > 2000) {
      throw new ValidationError('顧客希望は2000文字以内で入力してください');
    }

    const customer = ensureFound(
      await repos.customers.findById(input.customerId),
      '顧客',
      input.customerId,
    );
    const shipTo = ensureFound(
      await repos.customers.findAddress(input.shipToId),
      '配送先',
      input.shipToId,
    );
    if (shipTo.customerId !== input.customerId) {
      throw new ValidationError('配送先が指定した顧客に属していません');
    }

    const salesRep = await normalizeOptionValue(repos, 'sales_rep', input.salesRep, '営業担当');
    const orderChannel = await normalizeOptionValue(
      repos,
      'order_channel',
      input.orderChannel,
      '受注方法',
    );
    const dealType = await normalizeOptionValue(repos, 'deal_type', input.dealType, '取引区分');

    const today = todayInTokyo();
    const orderId = randomUUID();
    const lines: SalesOrderLineEntity[] = [];
    for (const inputLine of input.lines) {
      const product = await repos.products.findById(inputLine.productId);
      if (!product) {
        throw new ValidationError('有効な製品を指定してください', {
          productId: inputLine.productId,
        });
      }
      if (!product.isActive) {
        throw new ValidationError('無効な製品は受注できません', {
          productId: inputLine.productId,
        });
      }
      const resolvedPrice = await this.priceService.resolveDetailedWith(
        repos,
        input.customerId,
        inputLine.productId,
        today,
      );
      const orderLineType = product.orderLineType ?? 'product';
      let unitPrice = resolvedPrice.unitPrice;
      if (orderLineType !== 'product' && inputLine.unitPrice !== undefined && inputLine.unitPrice !== null) {
        if (!Number.isFinite(inputLine.unitPrice)) {
          throw new ValidationError('送料・値引きの金額が不正です');
        }
        unitPrice = inputLine.unitPrice;
      }
      if (orderLineType === 'discount' && unitPrice > 0) {
        throw new ValidationError('値引きは0円以下で入力してください');
      }
      if (orderLineType === 'shipping' && unitPrice < 0) {
        throw new ValidationError('送料は0円以上で入力してください');
      }
      if (orderLineType !== 'product' && inputLine.quantity !== 1) {
        throw new ValidationError('送料・値引きの数量は1で登録してください');
      }
      // 単位は画面で未指定でも製品マスタの単位で補完する（画面だけに依存しない）。
      const orderUnit = await normalizeOptionValue(
        repos,
        'order_unit',
        inputLine.orderUnit ?? product.unit,
        '単位',
      );
      const pieceQty = orderLineType !== 'product'
        ? 0
        :
        inputLine.pieceQty !== undefined && inputLine.pieceQty !== null
          ? inputLine.pieceQty
          : inputLine.quantity * (product.packQty ?? 1);
      lines.push({
        id: randomUUID(),
        salesOrderId: orderId,
        productId: product.id,
        productCode: product.productCode,
        productName: product.productName,
        modelNo: product.modelNo,
        specNote: product.specNote,
        supplierId: product.supplierId,
        quantity: inputLine.quantity,
        unitPrice,
        listUnitPrice: resolvedPrice.listUnitPrice,
        discountRate: resolvedPrice.discountRate,
        priceSource: orderLineType === 'product' ? resolvedPrice.source : 'adjustment',
        orderLineType,
        currency: 'JPY',
        lineStatus: orderLineType === 'product'
          ? SALES_ORDER_LINE_STATUS.RECEIVED
          : SALES_ORDER_LINE_STATUS.COMPLETED,
        shippedQuantity: 0,
        orderUnit: orderUnit ?? null,
        pieceQty,
        productNote: normalizeText(inputLine.productNote) ?? null,
        stockCheckStatus: null,
        isActive: true,
      });
    }

    const totalAmount = calculateTotalAmount(lines);
    if (totalAmount < 0) {
      throw new ValidationError('値引き後の合計金額は0円以上にしてください');
    }
    // 受付順の全体通番をDB sequenceから取得する（GAP-03）。
    const receptionNo =
      typeof repos.salesOrders.allocateReceptionNo === 'function'
        ? await repos.salesOrders.allocateReceptionNo()
        : undefined;
    const order: SalesOrderEntity = {
      id: orderId,
      orderNo: await repos.salesOrders.generateOrderNo(todayAsUtcDate(), receptionNo),
      receptionNo,
      orderDate: today,
      customerId: customer.id,
      customerName: customer.clinicName,
      shipToId: shipTo.id,
      shipToName: shipTo.shipToName,
      requestedDate: null,
      status: '受付',
      totalAmount,
      currency: 'JPY',
      note: input.note ?? null,
      salesRep: salesRep ?? null,
      orderChannel: orderChannel ?? null,
      dealType: dealType ?? null,
      billingNote: normalizeText(input.billingNote) ?? null,
      isActive: true,
      lines,
      paymentStatus: '未請求',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    await repos.salesOrders.save(order, idempotency);
    // 顧客希望は日付型ではなく経過メモとして保存する（GAP-04）。
    if (customerRequestNote && typeof repos.orderStatusNotes?.create === 'function') {
      await repos.orderStatusNotes.create({
        id: randomUUID(),
        salesOrderId: orderId,
        notedOn: today,
        content: customerRequestNote,
        tag: null,
      });
    }
    return order;
  }

  /** 受注の運用列（営業担当・受注方法・取引区分・請求の備考・明細の単位など）の更新 */
  async updateManagement(
    id: string,
    input: UpdateSalesOrderManagementInput,
    actor: Actor,
  ): Promise<SalesOrderEntity> {
    for (const line of input.lines ?? []) {
      if (line.pieceQty !== undefined && line.pieceQty !== null) {
        ensureNonNegativeInteger(line.pieceQty, '本数');
      }
    }
    return this.uow.run(async (repos) => {
      const order = ensureFound(await repos.salesOrders.findById(id), '受注', id);
      if (order.status === '取消') {
        throw new BusinessRuleViolationError('取消済みの受注は更新できません');
      }
      const lineIds = new Set(order.lines.map((line) => line.id));
      for (const line of input.lines ?? []) {
        if (!lineIds.has(line.id)) {
          throw new ValidationError(`受注明細 ${line.id} はこの受注に属していません`, {
            salesOrderLineId: line.id,
          });
        }
      }

      const normalized: UpdateSalesOrderManagementInput = {
        salesRep: await normalizeOptionValue(repos, 'sales_rep', input.salesRep, '営業担当'),
        orderChannel: await normalizeOptionValue(
          repos,
          'order_channel',
          input.orderChannel,
          '受注方法',
        ),
        dealType: await normalizeOptionValue(repos, 'deal_type', input.dealType, '取引区分'),
        billingNote: normalizeText(input.billingNote),
        lines: [],
      };
      for (const line of input.lines ?? []) {
        normalized.lines!.push({
          id: line.id,
          orderUnit: await normalizeOptionValue(repos, 'order_unit', line.orderUnit, '単位'),
          pieceQty: line.pieceQty,
          productNote: normalizeText(line.productNote),
          stockCheckStatus: await normalizeOptionValue(
            repos,
            'progress',
            line.stockCheckStatus,
            '在庫確認',
          ),
        });
      }
      await repos.salesOrders.updateManagement(id, normalized, actor.id);
      return ensureFound(await repos.salesOrders.findById(id), '受注', id);
    }, actor);
  }

  private async buildEditableLine(
    repos: RepositoryContext,
    order: SalesOrderEntity,
    input: SaveSalesOrderLineInput,
    existing?: SalesOrderLineEntity,
  ): Promise<SalesOrderLineEntity> {
    ensurePositiveInteger(input.quantity, '数量');
    if (input.pieceQty !== undefined && input.pieceQty !== null) {
      ensureNonNegativeInteger(input.pieceQty, '本数');
    }
    const product = await repos.products.findById(input.productId);
    if (!product?.isActive) {
      throw new ValidationError('有効な製品を指定してください', { productId: input.productId });
    }
    const price = await this.priceService.resolveDetailedWith(
      repos,
      order.customerId,
      product.id,
      order.orderDate,
    );
    const orderLineType = product.orderLineType ?? 'product';
    if (orderLineType !== 'product' && input.quantity !== 1) {
      throw new ValidationError('送料・値引きの数量は1で登録してください');
    }
    const orderUnit = await normalizeOptionValue(
      repos,
      'order_unit',
      input.orderUnit ?? product.unit,
      '単位',
    );
    return {
      id: existing?.id ?? randomUUID(),
      salesOrderId: order.id,
      productId: product.id,
      productCode: product.productCode,
      productName: product.productName,
      modelNo: product.modelNo,
      specNote: product.specNote,
      supplierId: product.supplierId,
      quantity: input.quantity,
      unitPrice: price.unitPrice,
      listUnitPrice: price.listUnitPrice,
      discountRate: price.discountRate,
      priceSource: orderLineType === 'product' ? price.source : 'adjustment',
      orderLineType,
      currency: order.currency,
      lineStatus: existing?.lineStatus ?? (
        orderLineType === 'product'
          ? SALES_ORDER_LINE_STATUS.RECEIVED
          : SALES_ORDER_LINE_STATUS.COMPLETED
      ),
      shippedQuantity: existing?.shippedQuantity ?? 0,
      orderUnit: orderUnit ?? null,
      pieceQty: orderLineType !== 'product'
        ? 0
        : input.pieceQty ?? input.quantity * (product.packQty ?? 1),
      productNote: normalizeText(input.productNote) ?? null,
      stockCheckStatus: existing?.stockCheckStatus ?? null,
      isActive: true,
    };
  }

  private async ensureLineHasNoDownstream(
    repos: RepositoryContext,
    order: SalesOrderEntity,
    line: SalesOrderLineEntity,
  ): Promise<void> {
    const purchaseOrder = await repos.purchaseOrders.findByOrderLineId(line.id);
    if (purchaseOrder) {
      throw new BusinessRuleViolationError(
        `受注明細は発注 ${purchaseOrder.poNo} に紐づいているため変更できません。先に発注を削除してください`,
      );
    }
    const invoices = await repos.invoices.findBySalesOrderId(order.id);
    const invoice = invoices.find((item) =>
      item.lines.some((invoiceLine) => invoiceLine.salesOrderLineId === line.id),
    );
    if (invoice) {
      throw new BusinessRuleViolationError(
        `受注明細は請求 ${invoice.invoiceNo} に含まれているため変更できません`,
      );
    }
    const shipments = await repos.shipments.findExistingByOrderLine(line.id);
    if (shipments.length > 0 || line.shippedQuantity > 0) {
      throw new BusinessRuleViolationError('出荷済みの受注明細は変更できません');
    }
  }

  private async refreshOrderAfterLineChange(
    repos: RepositoryContext,
    orderId: string,
    actorId: string,
  ): Promise<SalesOrderEntity> {
    const lines = await repos.salesOrders.findLinesByOrderId(orderId);
    const totalAmount = calculateTotalAmount(
      lines.filter((line) => line.lineStatus !== SALES_ORDER_LINE_STATUS.CANCELLED),
    );
    if (totalAmount < 0) {
      throw new ValidationError('値引き後の合計金額は0円以上にしてください');
    }
    await repos.salesOrders.updateTotalAmount(orderId, totalAmount, actorId);
    await syncSalesOrderStatus(repos, orderId, actorId);
    return ensureFound(await repos.salesOrders.findById(orderId), '受注', orderId);
  }

  async addLine(
    orderId: string,
    input: SaveSalesOrderLineInput,
    actor: Actor,
  ): Promise<SalesOrderEntity> {
    return this.uow.run(async (repos) => {
      const order = ensureFound(await repos.salesOrders.findById(orderId), '受注', orderId);
      if (order.status === '取消') {
        throw new BusinessRuleViolationError('取消済みの受注には製品を追加できません');
      }
      const line = await this.buildEditableLine(repos, order, input);
      await repos.salesOrders.insertLine(line, actor.id);
      return this.refreshOrderAfterLineChange(repos, orderId, actor.id);
    }, actor);
  }

  async updateLine(
    orderId: string,
    lineId: string,
    input: SaveSalesOrderLineInput,
    actor: Actor,
  ): Promise<SalesOrderEntity> {
    return this.uow.run(async (repos) => {
      const order = ensureFound(await repos.salesOrders.findById(orderId), '受注', orderId);
      const line = ensureFound(order.lines.find((item) => item.id === lineId), '受注明細', lineId);
      if (line.lineStatus === SALES_ORDER_LINE_STATUS.CANCELLED) {
        throw new BusinessRuleViolationError('取消済みの受注明細は変更できません');
      }
      await this.ensureLineHasNoDownstream(repos, order, line);
      const updated = await this.buildEditableLine(repos, order, input, line);
      await repos.salesOrders.updateLine(updated, actor.id);
      return this.refreshOrderAfterLineChange(repos, orderId, actor.id);
    }, actor);
  }

  async cancelLines(
    orderId: string,
    input: CancelSalesOrderLinesInput,
    actor: Actor,
  ): Promise<SalesOrderEntity> {
    const reason = input.reason.trim();
    if (!reason) throw new ValidationError('取消理由を入力してください');
    return this.uow.run(async (repos) => {
      const order = ensureFound(await repos.salesOrders.findById(orderId), '受注', orderId);
      const uniqueIds = [...new Set(input.lineIds)];
      if (uniqueIds.length === 0) throw new ValidationError('取消対象を選択してください');
      const targets = order.lines.filter((line) => uniqueIds.includes(line.id));
      if (targets.length !== uniqueIds.length) {
        throw new ValidationError('この受注に属さない受注明細が含まれています');
      }
      for (const line of targets) {
        if (line.lineStatus === SALES_ORDER_LINE_STATUS.CANCELLED) continue;
        await this.ensureLineHasNoDownstream(repos, order, line);
      }
      await repos.salesOrders.cancelLines(orderId, uniqueIds, actor.id);
      for (const lineId of uniqueIds) {
        await repos.auditLogs.save({
          tableName: 'sales_order_line_cancellations',
          recordId: lineId,
          action: 'INSERT',
          newData: { salesOrderId: orderId, reason },
        }, actor.id);
      }
      return this.refreshOrderAfterLineChange(repos, orderId, actor.id);
    }, actor);
  }

  /** 経過メモ（日付の昇順） */
  async listNotes(salesOrderId: string): Promise<{ items: OrderStatusNoteEntity[] }> {
    ensureFound(await this.uow.repos.salesOrders.findById(salesOrderId), '受注', salesOrderId);
    return { items: await this.uow.repos.orderStatusNotes.listBySalesOrderId(salesOrderId) };
  }

  /** 経過メモの追加。notedOn 省略時は今日（Asia/Tokyo）。 */
  async addNote(
    salesOrderId: string,
    input: CreateOrderStatusNoteInput,
    actor: Actor,
  ): Promise<OrderStatusNoteEntity> {
    const content = input.content.trim();
    if (!content) {
      throw new ValidationError('内容を入力してください');
    }
    if (content.length > 2000) {
      throw new ValidationError('内容は2000文字以内で入力してください');
    }
    if (input.notedOn && !isValidDateString(input.notedOn)) {
      throw new ValidationError('日付の形式が不正です', { notedOn: input.notedOn });
    }
    return this.uow.run(async (repos) => {
      ensureFound(await repos.salesOrders.findById(salesOrderId), '受注', salesOrderId);
      return repos.orderStatusNotes.create(
        {
          id: randomUUID(),
          salesOrderId,
          notedOn: input.notedOn ?? todayInTokyo(),
          content,
          tag: await normalizeOptionValue(repos,'note_tag',input.tag,'タグ'),
        },
        actor.id,
      );
    }, actor);
  }

  /** 経過メモの削除（論理削除） */
  async deleteNote(salesOrderId: string, noteId: string, actor: Actor): Promise<void> {
    await this.uow.run(async (repos) => {
      const note = ensureFound(await repos.orderStatusNotes.findById(noteId), '経過メモ', noteId);
      if (note.salesOrderId !== salesOrderId) {
        throw new ValidationError('経過メモがこの受注に属していません', { noteId });
      }
      await repos.orderStatusNotes.deactivate(noteId, actor.id);
    }, actor);
  }

  /** 受注取消（未出荷のみ） */
  async cancelOrder(id: string, actor: Actor): Promise<SalesOrderEntity> {
    return this.uow.run(async (repos) => {
      const order = ensureFound(await repos.salesOrders.findById(id), '受注', id);
      if (order.status === '取消') {
        return order;
      }
      const blocked = order.lines.some(
        (line) => line.lineStatus === '出荷済' || line.lineStatus === '完了',
      );
      if (blocked) {
        throw new BusinessRuleViolationError('出荷済みの受注は取消できません');
      }
      const invoices = await repos.invoices.findBySalesOrderId(id);
      if (invoices.length > 0) {
        throw new BusinessRuleViolationError('請求済みの受注は取消できません');
      }
      await repos.salesOrders.cancel(id, actor.id);
      return ensureFound(await repos.salesOrders.findById(id), '受注', id);
    }, actor);
  }
}
