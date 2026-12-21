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
  UpdatePaymentInput,
  UpdateInvoiceSendingInput,
} from '../domain/entities/invoice.entity.js';
import type { CustomerEntity } from '../domain/entities/customer.entity.js';
import type { BillingAccountEntity } from '../domain/entities/billing-hierarchy.entity.js';
import { buildInvoiceDocumentSnapshot } from '../domain/entities/invoice-document-builder.js';
import type {
  AddInvoiceSendHistoryInput,
  InvoiceDocumentEntity,
  InvoiceDocumentSnapshot,
  InvoiceSendHistoryEntity,
} from '../domain/entities/invoice-document.entity.js';
import type { RepositoryContext } from '../domain/repositories/unit-of-work.interface.js';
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
  billingAccountId?: string;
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

  private roundMoney(value: number, currency: string): number {
    const scale = currency === 'USD' ? 100 : 1;
    return Math.round((value + Number.EPSILON) * scale) / scale;
  }

  private floorMoney(value: number, currency: string): number {
    const scale = currency === 'USD' ? 100 : 1;
    return Math.floor((value + Number.EPSILON) * scale) / scale;
  }

  private async resolveExchangeRate(
    repos: RepositoryContext,
    sourceCurrency: string,
    targetCurrency: string,
    date: string,
  ): Promise<number> {
    if (sourceCurrency === targetCurrency) return 1;
    const rate = await repos.exchangeRates?.findRate(sourceCurrency, targetCurrency, date);
    if (!rate) {
      throw new BusinessRuleViolationError(
        `${date}に有効な為替レート（${sourceCurrency} → ${targetCurrency}）がありません。マスター管理の「為替レート」に登録してください`,
      );
    }
    return rate;
  }

  async previewInvoice(input: {
    salesOrderId: string;
    invoiceDate?: string;
    currency: 'JPY' | 'USD' | 'KRW';
    applyAnnualQuantityDiscount?: boolean;
  }): Promise<{
    subtotal: number;
    tax: number;
    total: number;
    currency: string;
    conversions: Array<{ sourceCurrency: string; targetCurrency: string; rate: number }>;
  }> {
    if (input.invoiceDate && !isValidDateString(input.invoiceDate)) {
      throw new ValidationError('請求日の形式が不正です');
    }
    const invoiceDate = input.invoiceDate ?? todayInTokyo();
    const order = ensureFound(
      await this.uow.repos.salesOrders.findById(input.salesOrderId),
      '受注',
      input.salesOrderId,
    );
    const eligibleLines = order.lines.filter(
      (line) => line.lineStatus !== SALES_ORDER_LINE_STATUS.CANCELLED,
    );
    if (eligibleLines.length === 0) throw new BusinessRuleViolationError('請求できる明細がありません');
    const rates = new Map<string, number>();
    let subtotal = 0;
    for (const line of eligibleLines) {
      const sourceCurrency = line.currency || order.currency;
      let rate = rates.get(sourceCurrency);
      if (rate === undefined) {
        rate = await this.resolveExchangeRate(
          this.uow.repos,
          sourceCurrency,
          input.currency,
          invoiceDate,
        );
        rates.set(sourceCurrency, rate);
      }
      const convertedBase = this.roundMoney(line.quantity * line.unitPrice * rate, input.currency);
      let convertedDiscount = 0;
      if (input.applyAnnualQuantityDiscount && line.orderLineType === 'product') {
        const setting = await this.uow.repos.prices.resolveAnnualQuantityDiscount(order.customerId, line.productId);
        if (setting) {
          const discountRate = await this.resolveExchangeRate(this.uow.repos, 'JPY', input.currency, invoiceDate);
          convertedDiscount = this.roundMoney(
            (line.pieceQty ?? line.quantity) * setting.discountPerPiece * discountRate,
            input.currency,
          );
        }
      }
      subtotal += Math.max(0, convertedBase - convertedDiscount);
    }
    subtotal = this.roundMoney(subtotal, input.currency);
    const tax = this.floorMoney(subtotal * CONSUMPTION_TAX_RATE, input.currency);
    return {
      subtotal,
      tax,
      total: subtotal + tax,
      currency: input.currency,
      conversions: [...rates.entries()].map(([sourceCurrency, rate]) => ({
        sourceCurrency,
        targetCurrency: input.currency,
        rate,
      })),
    };
  }

  async list(query: InvoiceListQuery) {
    const limit = clampPageSize(query.limit);
    const offset = parseOffset(query.offset);
    const status = query.status ? normalizeInvoiceStatus(query.status) : undefined;
    const result = await this.uow.repos.invoices.list({
      status,
      customerId: query.customerId,
      billingAccountId: query.billingAccountId,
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

  /** 院の現在有効な請求先割当から請求先と宛名スナップショットを解決する。 */
  private async resolveBillingContext(
    repos: RepositoryContext,
    customer: CustomerEntity,
    date: string,
  ): Promise<{
    billingAccount: BillingAccountEntity | null;
    addressee: {
      name: string;
      postalCode: string | null;
      address: string | null;
      email: string | null;
      paymentTerms: string | null;
    };
  }> {
    const fallback = {
      billingAccount: null as BillingAccountEntity | null,
      addressee: {
        name: customer.clinicName,
        postalCode: customer.postalCode,
        address: customer.address,
        email: customer.email,
        paymentTerms: customer.paymentTerms,
      },
    };
    const hierarchy = repos.billingHierarchy;
    if (!hierarchy || typeof hierarchy.findCurrentAssignmentByCustomer !== 'function') {
      return fallback;
    }
    const assignment = await hierarchy.findCurrentAssignmentByCustomer(customer.id, date);
    const billingAccount = assignment
      ? await hierarchy.findBillingAccountById(assignment.billingAccountId)
      : null;
    if (!billingAccount) return fallback;
    let name = billingAccount.billingName;
    if (billingAccount.invoiceAddresseeType === 'clinic') {
      name = customer.clinicName;
    } else if (billingAccount.invoiceAddresseeType === 'corporation') {
      name = customer.medicalCorporationName ?? billingAccount.billingName;
    }
    return {
      billingAccount,
      addressee: {
        name,
        postalCode: billingAccount.postalCode ?? customer.postalCode,
        address: billingAccount.address ?? customer.address,
        email: billingAccount.email ?? customer.email,
        paymentTerms: billingAccount.paymentTerms ?? customer.paymentTerms,
      },
    };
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
      const invoiceDate = input.invoiceDate ?? todayInTokyo();
      const billingContext = await this.resolveBillingContext(repos, customer, invoiceDate);
      const effectiveCycle = billingContext.billingAccount?.billingCycle ?? customer.billingCycle;
      if (effectiveCycle === BILLING_CYCLE.MONTHLY) {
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

      const dueDate = input.dueDate ?? addDays(invoiceDate, 14);
      const invoiceId = randomUUID();
      const currency = input.currency ?? 'JPY';
      const lines: InvoiceLineEntity[] = [];
      for (const line of eligibleLines) {
        const sourceAmount = line.quantity * line.unitPrice;
        const sourceCurrency = line.currency || order.currency;
        const exchangeRate = await this.resolveExchangeRate(repos, sourceCurrency, currency, invoiceDate);
        let annualDiscountRank: string | null = null;
        let annualDiscountPerPiece: number | null = null;
        let annualDiscountAmount = 0;
        if (input.applyAnnualQuantityDiscount && line.orderLineType === 'product') {
          const setting = await repos.prices.resolveAnnualQuantityDiscount(order.customerId, line.productId);
          if (setting) {
            annualDiscountRank = setting.rank;
            annualDiscountPerPiece = setting.discountPerPiece;
            const discountRate = await this.resolveExchangeRate(repos, 'JPY', currency, invoiceDate);
            annualDiscountAmount = this.roundMoney(
              (line.pieceQty ?? line.quantity) * setting.discountPerPiece * discountRate,
              currency,
            );
          }
        }
        lines.push({
          id: randomUUID(),
          invoiceId,
          salesOrderLineId: line.id,
          shipmentLineId: null,
          amount: Math.max(0, this.roundMoney(sourceAmount * exchangeRate, currency) - annualDiscountAmount),
          currency,
          sourceAmount,
          sourceCurrency,
          exchangeRate,
          productName: line.productName,
          quantity: line.quantity,
          annualDiscountRank,
          annualDiscountPerPiece,
          annualDiscountAmount,
          isActive: true,
        });
      }
      const subtotal = lines.reduce((total, line) => total + line.amount, 0);
      const tax = this.floorMoney(subtotal * CONSUMPTION_TAX_RATE, currency);

      const invoice: InvoiceEntity = {
        id: invoiceId,
        invoiceNo: await repos.invoices.generateInvoiceNo(dateStringToUtcDate(invoiceDate)),
        customerId: order.customerId,
        customerName: billingContext.addressee.name,
        billingAccountId: billingContext.billingAccount?.id ?? null,
        billingAccountName: billingContext.billingAccount?.billingName ?? null,
        invoiceAddresseeName: billingContext.addressee.name,
        invoiceAddresseeAddress: billingContext.addressee.address,
        invoiceAddresseeEmail: billingContext.addressee.email,
        invoiceAddresseePostalCode: billingContext.addressee.postalCode,
        invoiceAddresseePaymentTerms: billingContext.addressee.paymentTerms,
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
        currency,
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
      let customerId: string;
      let closingDay: number;
      let billingAccount: BillingAccountEntity | null = null;
      let addresseeName: string;
      let addresseeAddress: string | null;
      let addresseeEmail: string | null;
      let addresseePostalCode: string | null;
      let addresseePaymentTerms: string | null;

      if (input.billingAccountId) {
        billingAccount = ensureFound(
          await repos.billingHierarchy.findBillingAccountById(input.billingAccountId),
          '請求先',
          input.billingAccountId,
        );
        if (
          billingAccount.billingCycle !== BILLING_CYCLE.MONTHLY ||
          billingAccount.closingDay === null
        ) {
          throw new BusinessRuleViolationError('月締め設定の請求先のみ月締め請求を作成できます');
        }
        closingDay = billingAccount.closingDay;
        const existing = await repos.invoices.findMonthlyByBillingAccountAndMonth(
          billingAccount.id,
          billingMonthFirstDay,
        );
        if (existing) {
          throw new BusinessRuleViolationError('この月の月締め請求は作成済みです');
        }
        const period = calculateBillingPeriod(input.billingMonth, closingDay);
        const uninvoicedLines = await repos.invoices.findUninvoicedLinesByBillingAccountAndPeriod(
          billingAccount.id,
          period.from,
          period.to,
        );
        if (uninvoicedLines.length === 0) {
          throw new BusinessRuleViolationError('対象期間に請求できる明細がありません');
        }
        customerId = uninvoicedLines[0].customerId;
        addresseeName = billingAccount.billingName;
        addresseeAddress = billingAccount.address;
        addresseeEmail = billingAccount.email;
        addresseePostalCode = billingAccount.postalCode;
        addresseePaymentTerms = billingAccount.paymentTerms;
        const invoiceDate = input.invoiceDate ?? todayInTokyo();
        return this.saveMonthlyInvoice(repos, {
          customerId,
          billingAccount,
          addresseeName,
          addresseeAddress,
          addresseeEmail,
          addresseePostalCode,
          addresseePaymentTerms,
          billingMonthFirstDay,
          period,
          uninvoicedLines,
          invoiceDate,
          currency: input.currency,
          applyAnnualQuantityDiscount: input.applyAnnualQuantityDiscount,
        });
      }
      if (!input.customerId) {
        throw new ValidationError('顧客IDまたは請求先IDを指定してください');
      }
      const customer = ensureFound(
        await repos.customers.findById(input.customerId),
        '顧客',
        input.customerId,
      );
      const billingContext = await this.resolveBillingContext(repos, customer, todayInTokyo());
      billingAccount = billingContext.billingAccount;
      const effectiveCycle = billingAccount?.billingCycle ?? customer.billingCycle;
      closingDay = billingAccount?.closingDay ?? customer.closingDay ?? 0;
      if (effectiveCycle !== BILLING_CYCLE.MONTHLY || !closingDay) {
        throw new BusinessRuleViolationError('月締め設定の顧客のみ月締め請求を作成できます');
      }
      customerId = customer.id;
      addresseeName = billingContext.addressee.name;
      addresseeAddress = billingContext.addressee.address;
      addresseeEmail = billingContext.addressee.email;
      addresseePostalCode = billingContext.addressee.postalCode;
      addresseePaymentTerms = billingContext.addressee.paymentTerms;

      const existing = billingAccount
        ? await repos.invoices.findMonthlyByBillingAccountAndMonth(
            billingAccount.id,
            billingMonthFirstDay,
          )
        : await repos.invoices.findMonthlyByCustomerAndMonth(customer.id, billingMonthFirstDay);
      if (existing) {
        throw new BusinessRuleViolationError('この月の月締め請求は作成済みです');
      }

      const period = calculateBillingPeriod(input.billingMonth, closingDay);
      const uninvoicedLines = billingAccount
        ? await repos.invoices.findUninvoicedLinesByBillingAccountAndPeriod(
            billingAccount.id,
            period.from,
            period.to,
          )
        : await repos.invoices.findUninvoicedLinesByCustomerAndPeriod(
            customer.id,
            period.from,
            period.to,
          );
      if (uninvoicedLines.length === 0) {
        throw new BusinessRuleViolationError('対象期間に請求できる明細がありません');
      }
      const invoiceDate = input.invoiceDate ?? todayInTokyo();
      return this.saveMonthlyInvoice(repos, {
        customerId,
        billingAccount,
        addresseeName,
        addresseeAddress,
        addresseeEmail,
        addresseePostalCode,
        addresseePaymentTerms,
        billingMonthFirstDay,
        period,
        uninvoicedLines,
        invoiceDate,
        currency: input.currency,
        applyAnnualQuantityDiscount: input.applyAnnualQuantityDiscount,
      });
    }, actor);
  }

  private async saveMonthlyInvoice(
    repos: RepositoryContext,
    params: {
      customerId: string;
      billingAccount: BillingAccountEntity | null;
      addresseeName: string;
      addresseeAddress: string | null;
      addresseeEmail: string | null;
      addresseePostalCode: string | null;
      addresseePaymentTerms: string | null;
      billingMonthFirstDay: string;
      period: { from: string; to: string; closingDate: string };
      uninvoicedLines: Array<{
        id: string;
        salesOrderId: string;
        productId: string;
        currency: string;
        productName?: string;
        quantity: number;
        unitPrice: number;
        pieceQty: number | null;
        orderLineType?: 'product' | 'shipping' | 'discount';
      }>;
      invoiceDate: string;
      currency?: 'JPY' | 'USD' | 'KRW';
      applyAnnualQuantityDiscount?: boolean;
    },
  ): Promise<InvoiceEntity> {
    const { customerId, billingAccount, addresseeName, billingMonthFirstDay, period,
      uninvoicedLines, invoiceDate } = params;
    {
      const invoiceId = randomUUID();
      const currency = params.currency ?? 'JPY';
      const lines: InvoiceLineEntity[] = [];
      for (const line of uninvoicedLines) {
        const sourceAmount = line.quantity * line.unitPrice;
        const exchangeRate = await this.resolveExchangeRate(repos, line.currency, currency, invoiceDate);
        let annualDiscountRank: string | null = null;
        let annualDiscountPerPiece: number | null = null;
        let annualDiscountAmount = 0;
        if (params.applyAnnualQuantityDiscount && line.orderLineType === 'product') {
          const setting = await repos.prices.resolveAnnualQuantityDiscount(customerId, line.productId);
          if (setting) {
            annualDiscountRank = setting.rank;
            annualDiscountPerPiece = setting.discountPerPiece;
            const discountRate = await this.resolveExchangeRate(repos, 'JPY', currency, invoiceDate);
            annualDiscountAmount = this.roundMoney(
              (line.pieceQty ?? line.quantity) * setting.discountPerPiece * discountRate,
              currency,
            );
          }
        }
        lines.push({
          id: randomUUID(),
          invoiceId,
          salesOrderLineId: line.id,
          shipmentLineId: null,
          amount: Math.max(0, this.roundMoney(sourceAmount * exchangeRate, currency) - annualDiscountAmount),
          currency,
          sourceAmount,
          sourceCurrency: line.currency,
          exchangeRate,
          productName: line.productName,
          quantity: line.quantity,
          annualDiscountRank,
          annualDiscountPerPiece,
          annualDiscountAmount,
          isActive: true,
        });
      }
      const subtotal = lines.reduce((total, line) => total + line.amount, 0);
      const tax = this.floorMoney(subtotal * CONSUMPTION_TAX_RATE, currency);

      const invoice: InvoiceEntity = {
        id: invoiceId,
        invoiceNo: await repos.invoices.generateInvoiceNo(dateStringToUtcDate(invoiceDate)),
        customerId,
        customerName: addresseeName,
        billingAccountId: billingAccount?.id ?? null,
        billingAccountName: billingAccount?.billingName ?? null,
        invoiceAddresseeName: addresseeName,
        invoiceAddresseeAddress: params.addresseeAddress,
        invoiceAddresseeEmail: params.addresseeEmail,
        invoiceAddresseePostalCode: params.addresseePostalCode,
        invoiceAddresseePaymentTerms: params.addresseePaymentTerms,
        invoiceDate,
        dueDate: addDays(invoiceDate, 14),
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
    }
  }

  /** 請求書の送付情報更新。送付日設定かつ支払期限未設定なら +14 日を自動設定する。 */
  async updateSending(
    id: string,
    input: UpdateInvoiceSendingInput & { changeReason?: string },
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
          note: input.changeReason?.trim() || '請求編集画面から変更',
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
      if (input.paidAmount > invoice.unpaidAmount) {
        throw new BusinessRuleViolationError('入金額は現在の未入金額以下で入力してください');
      }
      const method = await normalizeOptionValue(
        repos,
        'TransferMethod',
        input.method,
        '入金方法',
      );
      const payment: PaymentEntity = {
        id: randomUUID(),
        invoiceId: invoice.id,
        paidDate: input.paidDate,
        paidAmount: input.paidAmount,
        currency: invoice.currency,
        method: method ?? null,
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

  private async recalculateAfterPaymentChange(
    repos: RepositoryContext,
    invoice: InvoiceEntity,
    changedOn: string,
    actor: Actor,
    note: string,
  ): Promise<InvoiceEntity> {
    const totalPaid = await repos.invoices.getTotalPaidAmount(invoice.id);
    const nextStatus = totalPaid >= invoice.amount
      ? INVOICE_STATUS.PAID
      : totalPaid > 0
        ? INVOICE_STATUS.PARTIALLY_PAID
        : INVOICE_STATUS.ISSUED;
    await repos.invoices.updateStatus(invoice.id, nextStatus, actor.id);
    const nextPaymentStatus = totalPaid >= invoice.amount ? PAYMENT_STATUS.PAID : PAYMENT_STATUS.UNPAID;
    if (invoice.paymentStatus !== nextPaymentStatus) {
      await repos.invoices.updatePaymentStatus(invoice.id, nextPaymentStatus, changedOn, actor.id);
      await repos.invoices.savePaymentStatusHistory({
        id: randomUUID(), invoiceId: invoice.id, fromStatus: invoice.paymentStatus,
        toStatus: nextPaymentStatus, changedOn, isCorrection: true, note,
        paymentImportRowId: null, createdAt: new Date().toISOString(), createdBy: actor.id,
      });
    }
    return ensureFound(await repos.invoices.findById(invoice.id), '請求', invoice.id);
  }

  async updatePayment(
    invoiceId: string,
    paymentId: string,
    input: UpdatePaymentInput,
    actor: Actor,
  ): Promise<InvoiceEntity> {
    if (!Number.isFinite(input.paidAmount) || input.paidAmount <= 0) {
      throw new ValidationError('入金額は0より大きい必要があります');
    }
    if (!isValidDateString(input.paidDate)) throw new ValidationError('入金日の形式が不正です');
    const reason = input.reason.trim();
    if (!reason) throw new ValidationError('訂正理由を入力してください');
    return this.uow.run(async (repos) => {
      const invoice = ensureFound(await repos.invoices.findById(invoiceId), '請求', invoiceId);
      const previous = ensureFound(await repos.invoices.findPaymentById(paymentId), '入金', paymentId);
      if (previous.invoiceId !== invoiceId) throw new ValidationError('入金がこの請求に属していません');
      await repos.invoices.deactivatePayment(paymentId, actor.id);
      const totalWithoutPrevious = await repos.invoices.getTotalPaidAmount(invoiceId);
      if (totalWithoutPrevious + input.paidAmount > invoice.amount) {
        throw new BusinessRuleViolationError('訂正後の入金合計が請求額を超えています');
      }
      const method = await normalizeOptionValue(
        repos,
        'TransferMethod',
        input.method,
        '入金方法',
      );
      const replacement: PaymentEntity = {
        id: randomUUID(), invoiceId, paidDate: input.paidDate, paidAmount: input.paidAmount,
        currency: invoice.currency, method: method ?? null, fee: input.fee ?? null, isActive: true,
      };
      await repos.invoices.savePayment(replacement);
      await repos.auditLogs.save({
        tableName: 'payment_corrections', recordId: replacement.id, action: 'INSERT',
        newData: { invoiceId, previousPaymentId: paymentId, reason },
      }, actor.id);
      return this.recalculateAfterPaymentChange(repos, invoice, input.paidDate, actor, reason);
    }, actor);
  }

  async cancelPayment(
    invoiceId: string,
    paymentId: string,
    reasonInput: string,
    actor: Actor,
  ): Promise<InvoiceEntity> {
    const reason = reasonInput.trim();
    if (!reason) throw new ValidationError('取消理由を入力してください');
    return this.uow.run(async (repos) => {
      const invoice = ensureFound(await repos.invoices.findById(invoiceId), '請求', invoiceId);
      const payment = ensureFound(await repos.invoices.findPaymentById(paymentId), '入金', paymentId);
      if (payment.invoiceId !== invoiceId) throw new ValidationError('入金がこの請求に属していません');
      await repos.invoices.deactivatePayment(paymentId, actor.id);
      await repos.auditLogs.save({
        tableName: 'payment_cancellations', recordId: paymentId, action: 'INSERT',
        newData: { invoiceId, reason },
      }, actor.id);
      return this.recalculateAfterPaymentChange(repos, invoice, todayInTokyo(), actor, reason);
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

  // ---- 請求書帳票と送付履歴（GAP-06） ----

  async generateDocument(
    invoiceId: string,
    actor: Actor,
    generationNote?: string | null,
  ): Promise<InvoiceDocumentEntity> {
    return this.uow.run(async (repos) => {
      const invoice = ensureFound(await repos.invoices.findById(invoiceId), '請求', invoiceId);
      const orderNos: string[] = [];
      for (const orderId of invoice.salesOrderIds) {
        const order = await repos.salesOrders.findById(orderId);
        if (order) orderNos.push(order.orderNo);
      }
      const snapshot: InvoiceDocumentSnapshot = buildInvoiceDocumentSnapshot(invoice, { orderNos });
      const versionNo = await repos.invoiceDocuments.nextDocumentVersion(invoiceId);
      const document: InvoiceDocumentEntity = {
        id: randomUUID(),
        invoiceId,
        versionNo,
        snapshot,
        generationNote: generationNote ?? (versionNo > 1 ? '再発行' : null),
        generatedAt: new Date().toISOString(),
        generatedBy: actor.id,
        isActive: true,
      };
      await repos.invoiceDocuments.saveDocument(document, actor.id);
      return document;
    }, actor);
  }

  async listDocuments(invoiceId: string): Promise<InvoiceDocumentEntity[]> {
    ensureFound(await this.uow.repos.invoices.findById(invoiceId), '請求', invoiceId);
    return this.uow.repos.invoiceDocuments.listDocuments(invoiceId);
  }

  async getDocument(invoiceId: string, documentId: string): Promise<InvoiceDocumentEntity> {
    const document = ensureFound(
      await this.uow.repos.invoiceDocuments.findDocumentById(documentId),
      '請求書帳票',
      documentId,
    );
    if (document.invoiceId !== invoiceId) {
      throw new ValidationError('請求書帳票が指定した請求に属していません');
    }
    return document;
  }

  async listSendHistory(invoiceId: string): Promise<InvoiceSendHistoryEntity[]> {
    ensureFound(await this.uow.repos.invoices.findById(invoiceId), '請求', invoiceId);
    return this.uow.repos.invoiceDocuments.listSendHistory(invoiceId);
  }

  async addSendHistory(
    invoiceId: string,
    input: AddInvoiceSendHistoryInput,
    actor: Actor,
  ): Promise<InvoiceSendHistoryEntity> {
    const sentAtValue = input.sentAt ?? new Date().toISOString();
    const parsed = new Date(sentAtValue);
    if (Number.isNaN(parsed.getTime())) {
      throw new ValidationError('送付日時の形式が不正です');
    }
    return this.uow.run(async (repos) => {
      const invoice = ensureFound(await repos.invoices.findById(invoiceId), '請求', invoiceId);
      if (input.invoiceDocumentId) {
        const document = ensureFound(
          await repos.invoiceDocuments.findDocumentById(input.invoiceDocumentId),
          '請求書帳票',
          input.invoiceDocumentId,
        );
        if (document.invoiceId !== invoiceId) {
          throw new ValidationError('請求書帳票が指定した請求に属していません');
        }
      }
      const sendMethod = await normalizeOptionValue(
        repos,
        'invoice_send_method',
        input.sendMethod,
        '送付方法',
      );
      const history: InvoiceSendHistoryEntity = {
        id: randomUUID(),
        invoiceId,
        invoiceDocumentId: input.invoiceDocumentId ?? null,
        sentAt: parsed.toISOString(),
        sendMethod: sendMethod ?? null,
        destination: normalizeText(input.destination) ?? null,
        note: normalizeText(input.note) ?? null,
        createdBy: actor.id,
        createdAt: new Date().toISOString(),
      };
      await repos.invoiceDocuments.saveSendHistory(history);
      // 既存の sent_date / send_method は最新送付履歴の互換列として維持する。
      await repos.invoices.updateSending(
        invoiceId,
        {
          sentDate: history.sentAt.slice(0, 10),
          sendMethod: history.sendMethod,
          dueDate:
            invoice.dueDate === null && history.sentAt
              ? addDays(history.sentAt.slice(0, 10), 14)
              : undefined,
        },
        actor.id,
      );
      return history;
    }, actor);
  }

  /** 請求・請求明細・入金を監査可能な論理削除にする。 */
  async deleteInvoice(id: string, actor: Actor): Promise<void> {
    await this.uow.run(async (repos) => {
      ensureFound(await repos.invoices.findById(id), '請求', id);
      await repos.invoices.delete(id, actor.id);
    }, actor);
  }
}
