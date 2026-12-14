import { randomUUID } from 'node:crypto';
import {
  BusinessRuleViolationError,
  ValidationError,
} from '../domain/errors/domain.error.js';
import type { Actor } from '../domain/entities/actor.entity.js';
import { calculateBillingPeriod } from '../domain/entities/billing-period.js';
import type {
  CreateInvoiceInput,
  CreateMonthlyInvoiceInput,
  InvoiceEntity,
  InvoiceLineEntity,
  PaymentEntity,
  RecordPaymentInput,
  RecordPaymentResult,
  UpdatePaymentStatusInput,
  UpdateInvoiceSendingInput,
} from '../domain/entities/invoice.entity.js';
import {
  BILLING_CYCLE,
  INVOICE_STATUS,
  INVOICE_TYPE,
  PAYMENT_STATUS,
  PAYMENT_STATUS_LABEL,
  canTransitionPaymentStatus,
  SALES_ORDER_LINE_STATUS,
  type InvoiceType,
} from '../domain/entities/status.js';
import type { IUnitOfWork } from '../domain/repositories/unit-of-work.interface.js';
import { normalizeInvoiceStatus } from '../domain/entities/status-mapper.js';
import { CONSUMPTION_TAX_RATE, clampPageSize, parseOffset } from '../config/constants.js';
import { addDays, dateStringToUtcDate, isValidDateString, todayInTokyo } from '../config/date.js';
import {
  completeOrderIfPaidAndDelivered,
  ensureFound,
  ensureOptionalDate,
  normalizeOptionValue,
  normalizeText,
} from './service-support.js';

export interface InvoiceListQuery {
  status?: string;
  customerId?: string;
  orderDateFrom?: string;
  orderDateTo?: string;
  invoiceType?: InvoiceType;
  billingMonth?: string;
  unsent?: boolean;
  limit?: number;
  offset?: number;
}

export class BillingService {
  constructor(private readonly uow: IUnitOfWork) {}

  async list(query: InvoiceListQuery) {
    const limit = clampPageSize(query.limit);
    const offset = parseOffset(query.offset);
    const status = query.status ? normalizeInvoiceStatus(query.status) : undefined;
    const result = await this.uow.repos.invoices.list({
      status,
      customerId: query.customerId,
      orderDateFrom: query.orderDateFrom,
      orderDateTo: query.orderDateTo,
      invoiceType: query.invoiceType,
      billingMonth: query.billingMonth,
      unsent: query.unsent,
      limit,
      offset,
    });
    return { ...result, limit, offset };
  }

  async getDetail(id: string): Promise<InvoiceEntity> {
    return ensureFound(await this.uow.repos.invoices.findById(id), '請求', id);
  }

  async getAmountHistory(id: string) {
    ensureFound(await this.uow.repos.invoices.findById(id), '請求', id);
    return this.uow.repos.invoices.listAmountHistory(id);
  }

  /** 前請求対応：受注単位（月締め以外の顧客）の請求を作成する。 */
  async createInvoice(input: CreateInvoiceInput, actor: Actor): Promise<InvoiceEntity> {
    if (input.invoiceDate && !isValidDateString(input.invoiceDate)) {
      throw new ValidationError('請求日の形式が不正です');
    }
    if (input.dueDate && !isValidDateString(input.dueDate)) {
      throw new ValidationError('支払期限の形式が不正です');
    }
    return this.uow.run(async (repos) => {
      const order = ensureFound(
        await repos.salesOrders.findById(input.salesOrderId),
        '受注',
        input.salesOrderId,
      );
      const customer = ensureFound(
        await repos.customers.findById(order.customerId),
        '顧客',
        order.customerId,
      );
      if (customer.billingCycle === BILLING_CYCLE.MONTHLY) {
        throw new BusinessRuleViolationError('月締めの顧客は月締め請求で作成してください');
      }
      const existing = await repos.invoices.findBySalesOrderId(order.id);
      if (existing.length > 0) {
        throw new BusinessRuleViolationError(
          `受注 ${order.orderNo} は既に請求済みです（${existing.map((inv) => inv.invoiceNo).join(', ')}）`,
        );
      }

      const eligibleLines = order.lines.filter(
        (line) => line.lineStatus !== SALES_ORDER_LINE_STATUS.CANCELLED,
      );
      if (eligibleLines.length === 0) {
        throw new BusinessRuleViolationError('請求できる明細がありません');
      }

      const invoiceDate = input.invoiceDate ?? todayInTokyo();
      const dueDate = input.dueDate ?? null;
      const invoiceId = randomUUID();
      const lines: InvoiceLineEntity[] = eligibleLines.map((line) => ({
        id: randomUUID(),
        invoiceId,
        salesOrderLineId: line.id,
        shipmentLineId: null,
        amount: line.quantity * line.unitPrice,
        currency: order.currency,
        productName: line.productName,
        quantity: line.quantity,
        isActive: true,
      }));
      const subtotal = lines.reduce((total, line) => total + line.amount, 0);
      const tax = Math.floor(subtotal * CONSUMPTION_TAX_RATE);

      const invoice: InvoiceEntity = {
        id: invoiceId,
        invoiceNo: await repos.invoices.generateInvoiceNo(dateStringToUtcDate(invoiceDate)),
        customerId: order.customerId,
        customerName: order.customerName,
        invoiceDate,
        dueDate,
        invoiceType: INVOICE_TYPE.PER_ORDER,
        billingMonth: null,
        closingDate: null,
        sentDate: null,
        sendMethod: null,
        paymentNotifiedDate: null,
        documentUrl: null,
        paymentAlertDate: null,
        amount: subtotal + tax,
        currency: order.currency,
        status: INVOICE_STATUS.ISSUED,
        paymentStatus: PAYMENT_STATUS.UNPAID,
        paymentStatusLabel: PAYMENT_STATUS_LABEL.unpaid,
        isActive: true,
        lines,
        payments: [],
        paidAmount: 0,
        unpaidAmount: subtotal + tax,
        salesOrderIds: [order.id],
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      await repos.invoices.save(invoice, lines);
      return ensureFound(await repos.invoices.findById(invoiceId), '請求', invoiceId);
    }, actor);
  }

  /** 月締め請求の作成。 */
  async createMonthlyInvoice(
    input: CreateMonthlyInvoiceInput,
    actor: Actor,
  ): Promise<InvoiceEntity> {
    if (!/^\d{4}-\d{2}$/.test(input.billingMonth)) {
      throw new ValidationError('請求対象月は YYYY-MM 形式で入力してください');
    }
    if (input.invoiceDate && !isValidDateString(input.invoiceDate)) {
      throw new ValidationError('請求日の形式が不正です');
    }
    const billingMonthFirstDay = `${input.billingMonth}-01`;

    return this.uow.run(async (repos) => {
      const customer = ensureFound(
        await repos.customers.findById(input.customerId),
        '顧客',
        input.customerId,
      );
      if (customer.billingCycle !== BILLING_CYCLE.MONTHLY || customer.closingDay === null) {
        throw new BusinessRuleViolationError('月締め設定の顧客のみ月締め請求を作成できます');
      }

      const existing = await repos.invoices.findMonthlyByCustomerAndMonth(
        customer.id,
        billingMonthFirstDay,
      );
      if (existing) {
        throw new BusinessRuleViolationError('この月の月締め請求は作成済みです');
      }

      const period = calculateBillingPeriod(input.billingMonth, customer.closingDay);
      const uninvoicedLines = await repos.invoices.findUninvoicedLinesByCustomerAndPeriod(
        customer.id,
        period.from,
        period.to,
      );
      if (uninvoicedLines.length === 0) {
        throw new BusinessRuleViolationError('対象期間に請求できる明細がありません');
      }

      const invoiceDate = input.invoiceDate ?? todayInTokyo();
      const invoiceId = randomUUID();
      const currency = uninvoicedLines[0]?.currency ?? 'JPY';
      const lines: InvoiceLineEntity[] = uninvoicedLines.map((line) => ({
        id: randomUUID(),
        invoiceId,
        salesOrderLineId: line.id,
        shipmentLineId: null,
        amount: line.quantity * line.unitPrice,
        currency: line.currency,
        productName: line.productName,
        quantity: line.quantity,
        isActive: true,
      }));
      const subtotal = lines.reduce((total, line) => total + line.amount, 0);
      const tax = Math.floor(subtotal * CONSUMPTION_TAX_RATE);

      const invoice: InvoiceEntity = {
        id: invoiceId,
        invoiceNo: await repos.invoices.generateInvoiceNo(dateStringToUtcDate(invoiceDate)),
        customerId: customer.id,
        customerName: customer.clinicName,
        invoiceDate,
        dueDate: null,
        invoiceType: INVOICE_TYPE.MONTHLY,
        billingMonth: billingMonthFirstDay,
        closingDate: period.closingDate,
        sentDate: null,
        sendMethod: null,
        paymentNotifiedDate: null,
        documentUrl: null,
        paymentAlertDate: null,
        amount: subtotal + tax,
        currency,
        status: INVOICE_STATUS.ISSUED,
        paymentStatus: PAYMENT_STATUS.UNPAID,
        paymentStatusLabel: PAYMENT_STATUS_LABEL.unpaid,
        isActive: true,
        lines,
        payments: [],
        paidAmount: 0,
        unpaidAmount: subtotal + tax,
        salesOrderIds: [...new Set(uninvoicedLines.map((line) => line.salesOrderId))],
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      await repos.invoices.save(invoice, lines);
      return ensureFound(await repos.invoices.findById(invoiceId), '請求', invoiceId);
    }, actor);
  }

  /** 請求書の送付情報更新。送付日設定かつ支払期限未設定なら +14 日を自動設定する。 */
  async updateSending(
    id: string,
    input: UpdateInvoiceSendingInput,
    actor: Actor,
  ): Promise<InvoiceEntity> {
    if (input.amount !== undefined && (!Number.isFinite(input.amount) || input.amount <= 0)) {
      throw new ValidationError('請求額は0より大きい金額を入力してください');
    }
    ensureOptionalDate(input.sentDate, '送付日');
    ensureOptionalDate(input.paymentNotifiedDate, '入金通知日');
    ensureOptionalDate(input.paymentAlertDate, 'アラート日');
    ensureOptionalDate(input.dueDate, '支払期限');

    let documentUrl = normalizeText(input.documentUrl);
    if (documentUrl !== undefined && documentUrl !== null) {
      let parsed: URL;
      try {
        parsed = new URL(documentUrl);
      } catch {
        throw new ValidationError('請求書リンクは有効なURLである必要があります');
      }
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        throw new ValidationError('請求書リンクは http または https の URL のみ指定できます');
      }
      documentUrl = parsed.toString();
    }

    return this.uow.run(async (repos) => {
      const invoice = ensureFound(await repos.invoices.findById(id), '請求', id);
      if (input.amount !== undefined) {
        const totalPaid = await repos.invoices.getTotalPaidAmount(id);
        if (input.amount < totalPaid) {
          throw new BusinessRuleViolationError('請求額を入金済金額より小さくすることはできません');
        }
      }
      const sendMethod = await normalizeOptionValue(
        repos,
        'invoice_send_method',
        input.sendMethod,
        '送付方法',
      );
      let dueDate = input.dueDate;
      if (
        input.sentDate !== undefined &&
        input.sentDate !== null &&
        dueDate === undefined &&
        invoice.dueDate === null
      ) {
        dueDate = addDays(input.sentDate, 14);
      }

      await repos.invoices.updateSending(
        id,
        {
          amount: input.amount,
          sentDate: input.sentDate,
          sendMethod,
          documentUrl,
          paymentNotifiedDate: input.paymentNotifiedDate,
          paymentAlertDate: input.paymentAlertDate,
          dueDate,
        },
        actor.id,
      );
      if (input.amount !== undefined && input.amount !== invoice.amount) {
        await repos.invoices.saveAmountHistory({
          id: randomUUID(),
          invoiceId: id,
          previousAmount: invoice.amount,
          newAmount: input.amount,
          currency: invoice.currency,
          note: '請求編集画面から変更',
          changedAt: new Date().toISOString(),
          changedBy: actor.id,
        });
      }
      return ensureFound(await repos.invoices.findById(id), '請求', id);
    }, actor);
  }

  /** UC-07: 入金登録・消込 */
  async recordPayment(input: RecordPaymentInput, actor: Actor): Promise<RecordPaymentResult> {
    if (!Number.isFinite(input.paidAmount) || input.paidAmount <= 0) {
      throw new ValidationError('入金額は0より大きい必要があります');
    }
    if (!isValidDateString(input.paidDate)) {
      throw new ValidationError('入金日の形式が不正です');
    }
    return this.uow.run(async (repos) => {
      const invoice = ensureFound(
        await repos.invoices.findById(input.invoiceId),
        '請求',
        input.invoiceId,
      );
      if (invoice.status === INVOICE_STATUS.PAID) {
        throw new BusinessRuleViolationError('既に入金済みの請求です');
      }
      const payment: PaymentEntity = {
        id: randomUUID(),
        invoiceId: invoice.id,
        paidDate: input.paidDate,
        paidAmount: input.paidAmount,
        currency: invoice.currency,
        method: input.method ?? null,
        fee: input.fee ?? null,
        isActive: true,
      };
      await repos.invoices.savePayment(payment);

      const totalPaid = await repos.invoices.getTotalPaidAmount(invoice.id);
      const completedSalesOrderIds: string[] = [];
      if (totalPaid >= invoice.amount) {
        await repos.invoices.updateStatus(invoice.id, INVOICE_STATUS.PAID, actor.id);
        if (invoice.paymentStatus !== PAYMENT_STATUS.PAID) {
          await repos.invoices.updatePaymentStatus(invoice.id, PAYMENT_STATUS.PAID, input.paidDate, actor.id);
          await repos.invoices.savePaymentStatusHistory({
            id: randomUUID(), invoiceId: invoice.id, fromStatus: invoice.paymentStatus,
            toStatus: PAYMENT_STATUS.PAID, changedOn: input.paidDate, isCorrection: false,
            note: '入金額が請求金額に達したため自動更新', paymentImportRowId: null,
            createdAt: new Date().toISOString(), createdBy: actor.id,
          });
        }
        const orderIds = await repos.invoices.findOrderIdsByInvoiceId(invoice.id);
        for (const orderId of orderIds) {
          if (await completeOrderIfPaidAndDelivered(repos, orderId, actor.id)) {
            completedSalesOrderIds.push(orderId);
          }
        }
      } else if (totalPaid > 0) {
        await repos.invoices.updateStatus(invoice.id, INVOICE_STATUS.PARTIALLY_PAID, actor.id);
      }

      return {
        invoice: ensureFound(await repos.invoices.findById(invoice.id), '請求', invoice.id),
        completedSalesOrderIds,
      };
    }, actor);
  }

  async getPaymentStatusHistory(invoiceId: string) {
    await this.getDetail(invoiceId);
    return { items: await this.uow.repos.invoices.listPaymentStatusHistory(invoiceId) };
  }

  async updatePaymentStatus(id: string, input: UpdatePaymentStatusInput, actor: Actor): Promise<InvoiceEntity> {
    const changedOn = input.changedOn ?? todayInTokyo();
    if (!isValidDateString(changedOn)) throw new ValidationError('通知日の形式が不正です');
    const note = input.note?.trim();
    if (input.correction && !note) throw new ValidationError('訂正の理由を入力してください');
    return this.uow.run(async (repos) => {
      const invoice = ensureFound(await repos.invoices.findById(id), '請求', id);
      if (invoice.paymentStatus === input.toStatus) return invoice;
      if (!input.correction && !canTransitionPaymentStatus(invoice.paymentStatus, input.toStatus)) {
        throw new BusinessRuleViolationError('この入金状態には変更できません');
      }
      const totalPaid = await repos.invoices.getTotalPaidAmount(id);
      if (input.toStatus === PAYMENT_STATUS.PAID && totalPaid < invoice.amount) {
        throw new BusinessRuleViolationError('入金合計が請求金額に達していないため、入金済みにできません');
      }
      if (input.toStatus !== PAYMENT_STATUS.PAID && totalPaid >= invoice.amount) {
        throw new BusinessRuleViolationError('請求金額の全額が入金済みのため、未入金または保留には変更できません');
      }
      await repos.invoices.updatePaymentStatus(id, input.toStatus, changedOn, actor.id);
      await repos.invoices.savePaymentStatusHistory({
        id: randomUUID(), invoiceId:id, fromStatus:invoice.paymentStatus, toStatus:input.toStatus,
        changedOn, isCorrection:Boolean(input.correction), note:note ?? null,
        paymentImportRowId:input.paymentImportRowId ?? null, createdAt:new Date().toISOString(), createdBy:actor.id,
      });
      if (input.toStatus === PAYMENT_STATUS.PAID) {
        await repos.invoices.updateStatus(id, INVOICE_STATUS.PAID, actor.id);
        for (const orderId of await repos.invoices.findOrderIdsByInvoiceId(id)) {
          await completeOrderIfPaidAndDelivered(repos, orderId, actor.id);
        }
      } else {
        await repos.invoices.updateStatus(
          id,
          totalPaid > 0 ? INVOICE_STATUS.PARTIALLY_PAID : INVOICE_STATUS.ISSUED,
          actor.id,
        );
      }
      return ensureFound(await repos.invoices.findById(id), '請求', id);
    }, actor);
  }

  /** F-73: 未入金額は保存せず請求金額と入金合計から算出する。 */
  async getUnpaidBalance(invoiceId: string): Promise<number> {
    const invoice = await this.getDetail(invoiceId);
    const totalPaid = await this.uow.repos.invoices.getTotalPaidAmount(invoiceId);
    return Math.max(invoice.amount - totalPaid, 0);
  }

  /** 請求・請求明細・入金を監査可能な論理削除にする。 */
  async deleteInvoice(id: string, actor: Actor): Promise<void> {
    await this.uow.run(async (repos) => {
      ensureFound(await repos.invoices.findById(id), '請求', id);
      await repos.invoices.delete(id, actor.id);
    }, actor);
  }
}
