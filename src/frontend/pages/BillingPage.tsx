import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { PageHeader } from '../components/elements/PageHeader';
import { CustomerPicker } from '../components/CustomerPicker';
import { OptionSelect } from '../components/elements/OptionSelect';
import { StatusPill } from '../components/elements/StatusPill';
import { ErrorAlert, LoadingState, SuccessAlert } from '../components/elements/StateViews';
import { CsvTransferButtons } from '../components/CsvTransferButtons';
import {
  addInvoiceSendHistory,
  createInvoice,
  createMonthlyInvoice,
  deleteInvoice,
  generateInvoiceDocument,
  getBillingAccountsForInvoices,
  getInvoice,
  getInvoiceAmountHistory,
  getInvoiceDocuments,
  getInvoiceSendHistory,
  getInvoices,
  previewInvoice,
  recordPayment,
  updateInvoicePaymentStatus,
  updateInvoiceSending,
} from '../features/billing/api/billingApi';
import { getCustomers } from '../features/master/api/masterApi';
import { getSalesOrders } from '../features/salesOrders/api/salesOrdersApi';
import { formatCurrency, formatDate, formatNumber, todayInputValue } from '../lib/format';
import { downloadCsv, required, type CsvRow } from '../lib/csv';
import type { InvoiceSummary } from '../types/api';

type PaymentStatus = 'unpaid' | 'notified' | 'hold_info_required' | 'hold_normal' | 'paid' | 'cancelled';
type InvoiceCurrency = 'JPY' | 'USD' | 'KRW';

const PAYMENT_STATUS_OPTIONS: Array<{ value: PaymentStatus; label: string }> = [
  { value: 'unpaid', label: '未入金' },
  { value: 'notified', label: 'Clinicからの振込通知受信' },
  { value: 'hold_normal', label: 'Payoneer保留状態' },
  { value: 'hold_info_required', label: 'Payoneer保留状態（追加情報要求）' },
  { value: 'paid', label: '入金済' },
  { value: 'cancelled', label: '取消' },
];

function addInputDays(value: string, days: number): string {
  const date = new Date(`${value}T00:00:00`);
  date.setDate(date.getDate() + days);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function BillingPage() {
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();

  const [orderId, setOrderId] = useState(searchParams.get('orderId') ?? '');
  const [invoiceDate, setInvoiceDate] = useState(todayInputValue());
  const [dueDate, setDueDate] = useState(() => addInputDays(todayInputValue(), 14));
  const [invoiceCurrency, setInvoiceCurrency] = useState<InvoiceCurrency>('JPY');
  const [applyAnnualDiscount, setApplyAnnualDiscount] = useState(false);
  const [createMode, setCreateMode] = useState<'per_order' | 'monthly'>('per_order');
  const [selectedInvoiceId, setSelectedInvoiceId] = useState(searchParams.get('invoiceId') ?? '');
  const [paidAmount, setPaidAmount] = useState(0);
  const [paidDate, setPaidDate] = useState(todayInputValue());
  const [method, setMethod] = useState('銀行振込');
  const [fee, setFee] = useState(0);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);

  // 絞り込みステート
  const [filterCustomerId, setFilterCustomerId] = useState('');
  const [filterBillingAccountId, setFilterBillingAccountId] = useState('');
  const [filterOrderDateFrom, setFilterOrderDateFrom] = useState('');
  const [filterOrderDateTo, setFilterOrderDateTo] = useState('');
  const [filterType, setFilterType] = useState<'' | 'per_order' | 'monthly'>('');
  const [filterMonth, setFilterMonth] = useState('');
  const [filterUnsent, setFilterUnsent] = useState(false);

  // 受注一覧の絞り込みステート
  const [billingOrderCustomerId, setBillingOrderCustomerId] = useState('');
  const [filterUnbilledOrders, setFilterUnbilledOrders] = useState(false);
  const [excludeMonthlyCustomers, setExcludeMonthlyCustomers] = useState(false);

  // 月締め請求作成ステート
  const [monthlyBillingAccountId, setMonthlyBillingAccountId] = useState('');
  const [monthlyBillingMonth, setMonthlyBillingMonth] = useState(todayInputValue().slice(0, 7));
  const [monthlyInvoiceDate, setMonthlyInvoiceDate] = useState(todayInputValue());
  const [monthlyInvoiceCurrency, setMonthlyInvoiceCurrency] = useState<InvoiceCurrency>('JPY');
  const [applyMonthlyAnnualDiscount, setApplyMonthlyAnnualDiscount] = useState(false);
  // 請求書の送付記録ステート
  const [sendHistoryAt, setSendHistoryAt] = useState(new Date().toISOString().slice(0, 16));
  const [sendHistoryMethod, setSendHistoryMethod] = useState<string | null>(null);
  const [sendHistoryDestination, setSendHistoryDestination] = useState('');
  const [sendHistoryNote, setSendHistoryNote] = useState('');

  // 送付情報編集ステート
  const [editingSendingId, setEditingSendingId] = useState<string | null>(null);
  const [editingOriginalDueDate, setEditingOriginalDueDate] = useState<string | null>(null);
  const [sendingInvoiceAmount, setSendingInvoiceAmount] = useState('');
  const [sentDate, setSentDate] = useState('');
  const [sendMethod, setSendMethod] = useState<string | null>(null);
  const [documentUrl, setDocumentUrl] = useState('');
  const [paymentNotifiedDate, setPaymentNotifiedDate] = useState('');
  const [paymentAlertDate, setPaymentAlertDate] = useState('');
  const [sendingDueDate, setSendingDueDate] = useState('');
  const [sendingPaidDate, setSendingPaidDate] = useState(todayInputValue());
  const [sendingPaidAmount, setSendingPaidAmount] = useState('');
  const [sendingPaymentStatus, setSendingPaymentStatus] = useState<PaymentStatus>('unpaid');
  const [sendingError, setSendingError] = useState<unknown>(null);
  const [deletingInvoice, setDeletingInvoice] = useState<InvoiceSummary | null>(null);
  const [historyInvoiceId, setHistoryInvoiceId] = useState('');

  const invoicesQuery = useQuery({
    queryKey: ['invoices', filterCustomerId, filterBillingAccountId, filterOrderDateFrom, filterOrderDateTo, filterType, filterMonth, filterUnsent],
    queryFn: () =>
      getInvoices({
        invoiceType: filterType || undefined,
        customerId: filterCustomerId || undefined,
        billingAccountId: filterBillingAccountId || undefined,
        orderDateFrom: filterOrderDateFrom || undefined,
        orderDateTo: filterOrderDateTo || undefined,
        billingMonth: filterMonth || undefined,
        unsent: filterUnsent ? true : undefined,
      }),
  });
  const billingAccountsQuery = useQuery({
    queryKey: ['billing-accounts-for-invoices'],
    queryFn: getBillingAccountsForInvoices,
  });
  const monthlyBillingAccounts = (billingAccountsQuery.data?.items ?? []).filter(
    (account) => account.billingCycle === 'monthly',
  );
  const invoices = invoicesQuery.data?.items ?? [];
  const ordersForBillingQuery = useQuery({
    queryKey: ['sales-orders', 'for-billing'],
    queryFn: () => getSalesOrders({ limit: 200 }),
  });
  const customersQuery = useQuery({
    queryKey: ['customers'],
    queryFn: getCustomers,
  });
  const monthlyCustomerIds = new Set(
    (customersQuery.data?.items ?? [])
      .filter((customer) => customer.billingCycle === 'monthly')
      .map((customer) => customer.id),
  );
  const billingOrders = (ordersForBillingQuery.data?.items ?? []).filter(
    (order) =>
      order.status !== '取消'
      && (!billingOrderCustomerId || order.customerId === billingOrderCustomerId)
      && (!filterUnbilledOrders || order.paymentStatus === '未請求')
      && (!excludeMonthlyCustomers || !monthlyCustomerIds.has(order.customerId)),
  );
  const invoicePreviewQuery = useQuery({
    queryKey: ['invoice-preview', orderId, invoiceDate, invoiceCurrency, applyAnnualDiscount],
    queryFn: () => previewInvoice({ salesOrderId: orderId, invoiceDate: invoiceDate || undefined, currency: invoiceCurrency, applyAnnualQuantityDiscount: applyAnnualDiscount }),
    enabled: Boolean(orderId && invoiceDate),
    retry: false,
  });
  const today = todayInputValue();
  const documentsQuery = useQuery({
    queryKey: ['invoice-documents', selectedInvoiceId],
    queryFn: () => getInvoiceDocuments(selectedInvoiceId),
    enabled: Boolean(selectedInvoiceId),
  });
  const sendHistoryQuery = useQuery({
    queryKey: ['invoice-send-history', selectedInvoiceId],
    queryFn: () => getInvoiceSendHistory(selectedInvoiceId),
    enabled: Boolean(selectedInvoiceId),
  });
  const generateDocumentMutation = useMutation({
    mutationFn: () => generateInvoiceDocument(selectedInvoiceId),
    onSuccess: async (document) => {
      setMessage(`請求書 v${document.versionNo} を作成しました`);
      setError(null);
      await queryClient.invalidateQueries({ queryKey: ['invoice-documents', selectedInvoiceId] });
      window.open(`/billing/${selectedInvoiceId}/document/${document.id}`, '_blank', 'noopener');
    },
    onError: setError,
  });
  const addSendHistoryMutation = useMutation({
    mutationFn: () =>
      addInvoiceSendHistory(selectedInvoiceId, {
        sentAt: sendHistoryAt ? new Date(sendHistoryAt).toISOString() : undefined,
        sendMethod: sendHistoryMethod,
        destination: sendHistoryDestination || null,
        note: sendHistoryNote || null,
      }),
    onSuccess: async () => {
      setMessage('送付記録を追加しました');
      setError(null);
      setSendHistoryNote('');
      await queryClient.invalidateQueries({ queryKey: ['invoice-send-history', selectedInvoiceId] });
      await queryClient.invalidateQueries({ queryKey: ['invoice', selectedInvoiceId] });
      await queryClient.invalidateQueries({ queryKey: ['invoices'] });
    },
    onError: setError,
  });
  const invoiceDetailQuery = useQuery({
    queryKey: ['invoice', selectedInvoiceId],
    queryFn: () => getInvoice(selectedInvoiceId),
    enabled: Boolean(selectedInvoiceId),
  });
  const editingInvoiceQuery = useQuery({
    queryKey: ['invoice', editingSendingId],
    queryFn: () => getInvoice(editingSendingId as string),
    enabled: Boolean(editingSendingId),
  });
  const amountHistoryQuery = useQuery({
    queryKey: ['invoice-amount-history', historyInvoiceId],
    queryFn: () => getInvoiceAmountHistory(historyInvoiceId),
    enabled: Boolean(historyInvoiceId),
  });

  useEffect(() => {
    const invoice = invoiceDetailQuery.data;
    if (invoice) {
      setPaidAmount(invoice.unpaidAmount);
    }
  }, [invoiceDetailQuery.data]);

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['invoices'] });
    void queryClient.invalidateQueries({ queryKey: ['invoice'] });
    void queryClient.invalidateQueries({ queryKey: ['sales-orders'] });
    void queryClient.invalidateQueries({ queryKey: ['sales-order-detail'] });
    void queryClient.invalidateQueries({ queryKey: ['dashboard-kpis'] });
  };

  const createMutation = useMutation({
    mutationFn: createInvoice,
    onSuccess: (invoice) => {
      setMessage(`請求 ${invoice.invoiceNo} を作成しました（税込 ${formatCurrency(invoice.amount, invoice.currency)}）`);
      setError(null);
      setSelectedInvoiceId(invoice.id);
      invalidate();
    },
    onError: (caught) => setError(caught),
  });

  const paymentMutation = useMutation({
    mutationFn: () =>
      recordPayment(selectedInvoiceId, {
        paidAmount,
        paidDate,
        method: method || undefined,
        fee: fee || undefined,
      }),
    onSuccess: (result) => {
      setMessage(
        result.invoice.status === '入金済'
          ? `入金を登録し、請求 ${result.invoice.invoiceNo} を入金済にしました`
          : `入金を登録しました（未入金 ${formatCurrency(result.invoice.unpaidAmount, result.invoice.currency)}）`,
      );
      setError(null);
      invalidate();
    },
    onError: (caught) => setError(caught),
  });

  const createMonthlyMutation = useMutation({
    mutationFn: createMonthlyInvoice,
    onSuccess: (invoice) => {
      setMessage(`月締め請求 ${invoice.invoiceNo} を作成しました（税込 ${formatCurrency(invoice.amount, invoice.currency)}）`);
      setError(null);
      setSelectedInvoiceId(invoice.id);
      invalidate();
    },
    onError: (caught) => setError(caught),
  });

  const updateSendingMutation = useMutation({
    mutationFn: async () => {
      if (!editingSendingId) throw new Error('請求が選択されていません');
      const invoiceAmount = Number(sendingInvoiceAmount);
      if (!Number.isFinite(invoiceAmount) || invoiceAmount <= 0) {
        throw new Error('請求額は0より大きい金額を入力してください');
      }
      const enteredAmount = sendingPaidAmount.trim() === '' ? 0 : Number(sendingPaidAmount);
      if (!Number.isFinite(enteredAmount) || enteredAmount < 0) {
        throw new Error('入金金額は0以上で入力してください');
      }
      if (enteredAmount > 0 && !sendingPaidDate) {
        throw new Error('入金日を入力してください');
      }
      const currentInvoice = invoices.find((invoice) => invoice.id === editingSendingId);
      if (
        sendingPaymentStatus === 'paid' &&
        currentInvoice &&
        currentInvoice.paidAmount + enteredAmount < currentInvoice.amount
      ) {
        throw new Error('入金済みにするには、請求金額に達する入金金額を入力してください');
      }
      const nextDueDate =
        sendingDueDate !== ''
          ? sendingDueDate
          : editingOriginalDueDate === null
            ? undefined
            : null;
      let invoice = await updateInvoiceSending(editingSendingId, {
        amount: invoiceAmount,
        sentDate: sentDate || null,
        sendMethod,
        documentUrl: documentUrl || null,
        paymentNotifiedDate: paymentNotifiedDate || null,
        paymentAlertDate: paymentAlertDate || null,
        dueDate: nextDueDate,
      });
      const changedOn = sendingPaidDate || paymentNotifiedDate || todayInputValue();

      if (sendingPaymentStatus !== 'paid' && invoice.paymentStatus !== sendingPaymentStatus) {
        invoice = await updateInvoicePaymentStatus(editingSendingId, {
          toStatus: sendingPaymentStatus,
          changedOn,
          correction: true,
          note: '請求編集画面から入金状態を変更',
        });
      }
      if (enteredAmount > 0) {
        invoice = (await recordPayment(editingSendingId, {
          paidAmount: enteredAmount,
          paidDate: sendingPaidDate,
        })).invoice;
      }
      if (sendingPaymentStatus === 'paid' && invoice.paymentStatus !== 'paid') {
        invoice = await updateInvoicePaymentStatus(editingSendingId, {
          toStatus: 'paid',
          changedOn,
          correction: true,
          note: '請求編集画面から入金状態を変更',
        });
      }
      return invoice;
    },
    onSuccess: (invoice) => {
      setMessage(`請求 ${invoice.invoiceNo} の送付・入金情報を更新しました`);
      setError(null);
      setSendingError(null);
      setEditingSendingId(null);
      invalidate();
    },
    onError: (caught) => {
      setError(caught);
      setSendingError(caught);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteInvoice(id),
    onSuccess: () => {
      const invoiceNo = deletingInvoice?.invoiceNo;
      if (selectedInvoiceId === deletingInvoice?.id) setSelectedInvoiceId('');
      setMessage(invoiceNo ? `請求 ${invoiceNo} を削除しました` : '請求を削除しました');
      setError(null);
      setDeletingInvoice(null);
      invalidate();
    },
    onError: (caught) => setError(caught),
  });

  useEffect(() => {
    if (!editingSendingId) return;
    const previousOverflow = document.body.style.overflow;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !updateSendingMutation.isPending) {
        setEditingSendingId(null);
      }
    };
    document.body.style.overflow = 'hidden';
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [editingSendingId, updateSendingMutation.isPending]);

  const startEditSending = (inv: InvoiceSummary) => {
    setEditingSendingId(inv.id);
    setEditingOriginalDueDate(inv.dueDate);
    setSendingInvoiceAmount(String(inv.amount));
    setSentDate(inv.sentDate ?? '');
    setSendMethod(inv.sendMethod);
    setDocumentUrl(inv.documentUrl ?? '');
    setPaymentNotifiedDate(inv.paymentNotifiedDate ?? '');
    setPaymentAlertDate(inv.paymentAlertDate ?? '');
    setSendingDueDate(inv.dueDate ?? '');
    setSendingPaidDate(todayInputValue());
    setSendingPaidAmount('');
    setSendingPaymentStatus(inv.paymentStatus);
    setMessage(null);
    setError(null);
    setSendingError(null);
  };

  const submitInvoice = () => {
    setMessage(null);
    setError(null);
    if (!orderId) {
      setError(new Error('受注を選択してください'));
      return;
    }
    createMutation.mutate({
      salesOrderId: orderId,
      invoiceDate: invoiceDate || undefined,
      dueDate: dueDate || undefined,
      currency: invoiceCurrency,
      applyAnnualQuantityDiscount: applyAnnualDiscount,
    });
  };

  const changeInvoiceDate = (value: string) => {
    setInvoiceDate(value);
    setDueDate(value ? addInputDays(value, 14) : '');
  };

  const selectBillingOrder = (selectedOrderId: string) => {
    setCreateMode('per_order');
    setOrderId(selectedOrderId);
    setMessage(null);
    setError(null);
  };

  const submitPayment = () => {
    setMessage(null);
    setError(null);
    if (!selectedInvoiceId) {
      setError(new Error('請求を選択してください'));
      return;
    }
    if (!paidAmount || paidAmount <= 0) {
      setError(new Error('入金額は0より大きい必要があります'));
      return;
    }
    if (!method) {
      setError(new Error('入金方法を選択してください'));
      return;
    }
    paymentMutation.mutate();
  };

  const exportCsv=async()=>{const exportItems=(await getInvoices({customerId:filterCustomerId||undefined,orderDateFrom:filterOrderDateFrom||undefined,orderDateTo:filterOrderDateTo||undefined,invoiceType:filterType||undefined,billingMonth:filterMonth||undefined,unsent:filterUnsent?true:undefined,limit:200,offset:0})).items;const details=await Promise.all(exportItems.map(inv=>getInvoice(inv.id)));downloadCsv(`invoices-${todayInputValue()}.csv`,['invoice_type','sales_order_id','customer_id','billing_month','invoice_date','due_date'],details.map(inv=>({invoice_type:inv.invoiceType,sales_order_id:inv.salesOrderIds[0]??'',customer_id:inv.customerId,billing_month:inv.billingMonth??'',invoice_date:inv.invoiceDate,due_date:inv.dueDate??''})))};
  const importCsv=async(rows:CsvRow[])=>{for(let index=0;index<rows.length;index+=1){const row=rows[index];const type=row.invoice_type||'per_order';const currency=(row.currency||'JPY') as InvoiceCurrency;if(type==='monthly')await createMonthlyInvoice({customerId:required(row,'customer_id',index+2),billingMonth:required(row,'billing_month',index+2),invoiceDate:row.invoice_date||undefined,currency});else await createInvoice({salesOrderId:required(row,'sales_order_id',index+2),invoiceDate:row.invoice_date||undefined,dueDate:row.due_date||undefined,currency})}invalidate()};

  return (
    <main className="page">
      <PageHeader
        eyebrow="BILLING & PAYMENTS"
        title="請求・入金"
        description="出荷済みの受注から請求を作成し、入金を消し込みます。未入金額は都度算出します。"
        showDate={false}
        actions={<CsvTransferButtons onExport={exportCsv} onImport={importCsv} onMessage={(next,error)=>{setMessage(next||null);setError(error??null)}}/>}
      />

      {message ? <SuccessAlert message={message} onDismiss={() => setMessage(null)} /> : null}
      {error ? <ErrorAlert error={error} /> : null}
      <div className="billing-top-grid">
      <section className="card billing-orders-card">
        <div className="billing-orders-heading">
          <div>
            <h2 className="card-title">受注一覧</h2>
            <p>請求を作成する受注を選択してください</p>
          </div>
          <div className="billing-orders-filters">
            <div className="billing-orders-customer-filter">
              <CustomerPicker
                value={billingOrderCustomerId}
                onChange={setBillingOrderCustomerId}
                emptyLabel="すべての顧客"
                compact
                allowClear
              />
            </div>
            <label>
              <input
                type="checkbox"
                checked={filterUnbilledOrders}
                onChange={(event) => setFilterUnbilledOrders(event.target.checked)}
              />
              未請求
            </label>
            <label>
              <input
                type="checkbox"
                checked={excludeMonthlyCustomers}
                onChange={(event) => setExcludeMonthlyCustomers(event.target.checked)}
              />
              月締め請求顧客を除く
            </label>
            <span className="billing-orders-count">{formatNumber(billingOrders.length)}件</span>
          </div>
        </div>
        {ordersForBillingQuery.isLoading ? <LoadingState /> : null}
        {ordersForBillingQuery.isError ? <div className="card-pad"><ErrorAlert error={ordersForBillingQuery.error} /></div> : null}
        {ordersForBillingQuery.data ? (
          <div className="billing-orders-table-wrap">
            <table className="billing-orders-table">
              <thead>
                <tr>
                  <th aria-label="選択" />
                  <th>受注日</th>
                  <th>受注番号</th>
                  <th>顧客</th>
                  <th>配送先</th>
                  <th>主な製品</th>
                  <th className="align-right">数量</th>
                  <th className="align-right">金額（税抜）</th>
                  <th>納期予定日</th>
                  <th>納期確定日</th>
                  <th>請求状態</th>
                </tr>
              </thead>
              <tbody>
                {billingOrders.map((order) => {
                  const isSelected = order.id === orderId;
                  return (
                    <tr key={order.id} className={isSelected ? 'selected' : undefined}>
                      <td className="billing-order-select-cell">
                        <button
                          type="button"
                          className={isSelected ? 'btn btn-primary' : 'btn btn-secondary'}
                          onClick={() => selectBillingOrder(order.id)}
                          aria-pressed={isSelected}
                        >
                          {isSelected ? '選択中' : '選択'}
                        </button>
                      </td>
                      <td className="nowrap">{formatDate(order.orderDate)}</td>
                      <td className="mono nowrap">{order.orderNo}</td>
                      <td className="billing-order-customer" title={order.customerName}>{order.customerName}</td>
                      <td className="nowrap">{order.shipToName}</td>
                      <td className="billing-order-product" title={order.mainProductName}>{order.mainProductName}</td>
                      <td className="align-right nowrap">{formatNumber(order.quantity)}</td>
                      <td className="align-right amount nowrap">{formatCurrency(order.totalAmount, order.currency)}</td>
                      <td className="nowrap">{formatDate(order.scheduledShipDate ?? null)}</td>
                      <td className="nowrap">{formatDate(order.confirmedShipDate ?? null)}</td>
                      <td className="nowrap">{order.paymentStatus}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : null}
      </section>

      <section className="card card-pad billing-create-card">
        <div className="billing-create-heading">
          <h2 className="section-title">請求を作成</h2>
          <fieldset className="billing-type-switch">
            <legend className="sr-only">請求方法</legend>
            <label className={createMode === 'per_order' ? 'active' : ''}>
              <input type="radio" name="billing-create-mode" value="per_order" checked={createMode === 'per_order'} onChange={() => setCreateMode('per_order')} />
              受注単位・前請求
            </label>
            <label className={createMode === 'monthly' ? 'active' : ''}>
              <input type="radio" name="billing-create-mode" value="monthly" checked={createMode === 'monthly'} onChange={() => setCreateMode('monthly')} />
              月締め請求
            </label>
          </fieldset>
        </div>

        {createMode === 'per_order' ? (
          <>
            <div className="billing-create-row">
              <div className="form-grid compact-entry-form billing-create-fields">
                <div className="field"><label htmlFor="billingOrder">受注番号</label><select id="billingOrder" value={orderId} onChange={(event) => selectBillingOrder(event.target.value)}><option value="">左の受注一覧から選択してください</option>{billingOrders.map((order) => <option key={order.id} value={order.id}>{order.orderNo}：{order.customerName}（{formatCurrency(order.totalAmount, order.currency)}）</option>)}</select></div>
                <div className="field"><label htmlFor="invoiceDate">請求日</label><input id="invoiceDate" type="date" value={invoiceDate} onChange={(event) => changeInvoiceDate(event.target.value)} /></div>
                <div className="field"><label htmlFor="dueDate">支払期限</label><input id="dueDate" type="date" value={dueDate} onChange={(event) => setDueDate(event.target.value)} /></div>
                <div className="field"><label htmlFor="invoiceCurrency">請求書の通貨</label><select id="invoiceCurrency" value={invoiceCurrency} onChange={(event) => setInvoiceCurrency(event.target.value as InvoiceCurrency)}><option value="JPY">円（JPY）</option><option value="USD">ドル（USD）</option><option value="KRW">ウォン（KRW）</option></select></div>
                <div className="field"><label>年間数量割引</label><button type="button" className={applyAnnualDiscount ? 'btn btn-primary' : 'btn btn-secondary'} onClick={() => setApplyAnnualDiscount((value) => !value)}>{applyAnnualDiscount ? '適用する（選択中）' : '年間数量割引を適用'}</button></div>
              </div>
              <button type="button" className="btn btn-primary billing-create-submit" disabled={createMutation.isPending} onClick={submitInvoice}>{createMutation.isPending ? '作成中…' : '請求を作成'}</button>
            </div>
            <div className="subtle billing-create-note">
              {invoicePreviewQuery.data ? <span>換算後：税抜 {formatCurrency(invoicePreviewQuery.data.subtotal, invoicePreviewQuery.data.currency)} ＋ 消費税 {formatCurrency(invoicePreviewQuery.data.tax, invoicePreviewQuery.data.currency)} ＝ <strong>{formatCurrency(invoicePreviewQuery.data.total, invoicePreviewQuery.data.currency)}</strong></span> : null}
              {invoicePreviewQuery.isError ? <span>換算できません。請求日に有効なレートを確認してください。</span> : null}
              <span> 通常は円（JPY）で請求します。<Link to="/master?table=exchange_rates">レートマスタを開く ↗</Link></span>
            </div>
          </>
        ) : (
          <div className="billing-create-row">
            <div className="form-grid compact-entry-form billing-create-fields">
              <div className="field"><label htmlFor="monthlyBillingAccount">月締め請求先</label><select id="monthlyBillingAccount" value={monthlyBillingAccountId} onChange={(event) => setMonthlyBillingAccountId(event.target.value)}><option value="">{monthlyBillingAccounts.length > 0 ? '選択してください' : '月締め設定の請求先がありません'}</option>{monthlyBillingAccounts.map((account) => <option key={account.id} value={account.id}>{account.billingCode}：{account.billingName}（{account.closingDay === 31 ? '末締め' : `${account.closingDay}日締め`}）</option>)}</select></div>
              <div className="field"><label htmlFor="monthlyBillingMonth">対象月</label><input id="monthlyBillingMonth" type="month" value={monthlyBillingMonth} onChange={(event) => setMonthlyBillingMonth(event.target.value)} /></div>
              <div className="field"><label htmlFor="monthlyInvoiceDate">請求日</label><input id="monthlyInvoiceDate" type="date" value={monthlyInvoiceDate} onChange={(event) => setMonthlyInvoiceDate(event.target.value)} /></div>
              <div className="field"><label htmlFor="monthlyDueDate">支払期限（自動）</label><input id="monthlyDueDate" type="date" value={monthlyInvoiceDate ? addInputDays(monthlyInvoiceDate, 14) : ''} readOnly /></div>
              <div className="field"><label htmlFor="monthlyInvoiceCurrency">請求書の通貨</label><select id="monthlyInvoiceCurrency" value={monthlyInvoiceCurrency} onChange={(event) => setMonthlyInvoiceCurrency(event.target.value as InvoiceCurrency)}><option value="JPY">円（JPY）</option><option value="USD">ドル（USD）</option><option value="KRW">ウォン（KRW）</option></select></div>
              <div className="field"><label>年間数量割引</label><button type="button" className={applyMonthlyAnnualDiscount ? 'btn btn-primary' : 'btn btn-secondary'} onClick={() => setApplyMonthlyAnnualDiscount((value) => !value)}>{applyMonthlyAnnualDiscount ? '適用する（選択中）' : '年間数量割引を適用'}</button></div>
            </div>
            <button type="button" className="btn btn-primary billing-create-submit" disabled={createMonthlyMutation.isPending} onClick={() => { setMessage(null); setError(null); if (!monthlyBillingAccountId || !monthlyBillingMonth) { setError(new Error('月締め請求先と対象月を選択してください')); return; } createMonthlyMutation.mutate({ billingAccountId: monthlyBillingAccountId, billingMonth: monthlyBillingMonth, invoiceDate: monthlyInvoiceDate || undefined, currency: monthlyInvoiceCurrency, applyAnnualQuantityDiscount: applyMonthlyAnnualDiscount }); }}>{createMonthlyMutation.isPending ? '作成中…' : '月締め請求を作成'}</button>
          </div>
        )}
      </section>
      </div>

      <section className="card">
          <div className="billing-invoice-list-header">
            <h2 className="card-title">請求一覧</h2>
            <div className="billing-inline-search" aria-label="請求一覧の検索条件">
              <div className="billing-filter-customer standard-customer-filter">
                <span>顧客</span>
                <CustomerPicker value={filterCustomerId} onChange={setFilterCustomerId} emptyLabel="すべての顧客" compact allowClear />
              </div>
              <label>
                <span>請求先</span>
                <select value={filterBillingAccountId} onChange={(event) => setFilterBillingAccountId(event.target.value)}>
                  <option value="">すべての請求先</option>
                  {(billingAccountsQuery.data?.items ?? []).map((account) => (
                    <option key={account.id} value={account.id}>{account.billingName}</option>
                  ))}
                </select>
              </label>
              <div className="billing-order-date-filter">
                <span>受注日</span>
                <div><input aria-label="受注日の開始日" type="date" value={filterOrderDateFrom} onChange={(event) => setFilterOrderDateFrom(event.target.value)} /><span>〜</span><input aria-label="受注日の終了日" type="date" value={filterOrderDateTo} onChange={(event) => setFilterOrderDateTo(event.target.value)} /></div>
              </div>
              <label>
                <span>対象月</span>
                <input type="month" value={filterMonth} onChange={(event) => setFilterMonth(event.target.value)} />
              </label>
              <label>
                <span>請求区分</span>
                <select value={filterType} onChange={(event) => setFilterType(event.target.value as '' | 'per_order' | 'monthly')}>
                  <option value="">すべての区分</option>
                  <option value="per_order">受注単位</option>
                  <option value="monthly">月締め</option>
                </select>
              </label>
              <label className="billing-inline-unsent">
                <span>送付状態</span>
                <span className="list-filter-checkbox">
                  <input type="checkbox" checked={filterUnsent} onChange={(event) => setFilterUnsent(event.target.checked)} />
                  未送付のみ
                </span>
              </label>
              <div className="billing-inline-search-actions">
                <button
                  type="button"
                  className="list-filter-reset"
                  disabled={!filterCustomerId && !filterOrderDateFrom && !filterOrderDateTo && !filterType && !filterMonth && !filterUnsent}
                  onClick={() => { setFilterCustomerId(''); setFilterOrderDateFrom(''); setFilterOrderDateTo(''); setFilterType(''); setFilterMonth(''); setFilterUnsent(false); }}
                >
                  ↻ リセット
                </button>
                <button type="button" className="btn btn-primary" onClick={() => void invoicesQuery.refetch()}>
                  検索
                </button>
              </div>
            </div>
          </div>
          {invoicesQuery.isLoading ? <LoadingState /> : null}
          {invoicesQuery.isError ? (
            <div className="card-pad">
              <ErrorAlert error={invoicesQuery.error} />
            </div>
          ) : null}
          {invoicesQuery.data ? (
            invoices.length === 0 ? (
              <div className="empty-state">
                {filterCustomerId || filterOrderDateFrom || filterOrderDateTo || filterType || filterMonth || filterUnsent
                  ? '検索条件に一致する請求はありません'
                  : '請求はまだありません'}
              </div>
            ) : (
              <div className="table-wrap">
                <table className="data-table billing-table">
                  <thead>
                    <tr>
                      <th>請求番号</th>
                      <th>区分</th>
                      <th>顧客</th>
                      <th>対象受注</th>
                      <th>請求日</th>
                      <th>送付日</th>
                      <th>送付方法</th>
                      <th>支払期限</th>
                      <th>入金通知日</th>
                      <th>状態</th>
                      <th>入金状態</th>
                      <th className="align-right">請求金額</th>
                      <th className="align-right">入金済</th>
                      <th className="align-right">未入金</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {invoices.map((invoice) => {
                      const overdueAlert =
                        Boolean(invoice.paymentAlertDate) &&
                        (invoice.paymentAlertDate as string) <= today &&
                        invoice.status !== '入金済';
                      const isEditingSending = editingSendingId === invoice.id;
                      return (
                        <tr
                          key={invoice.id}
                          style={
                            isEditingSending
                              ? { background: '#f0fdf4' }
                              : overdueAlert
                                ? { background: '#fef2f2' }
                                : undefined
                          }
                        >
                          <td className="mono">
                            {invoice.documentUrl ? (
                              <a
                                href={invoice.documentUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                style={{ color: 'var(--accent)', textDecoration: 'underline' }}
                              >
                                {invoice.invoiceNo}
                              </a>
                            ) : (
                              invoice.invoiceNo
                            )}
                          </td>
                          <td>{invoice.invoiceType === 'monthly' ? '月締め' : '受注'}</td>
                          <td>{invoice.customerName}</td>
                          <td className="mono">{invoice.orderNos.join(', ') || '—'}</td>
                          <td className="nowrap">{formatDate(invoice.invoiceDate)}</td>
                          <td className="nowrap">{formatDate(invoice.sentDate)}</td>
                          <td>{invoice.sendMethod ?? '—'}</td>
                          <td className="nowrap">{formatDate(invoice.dueDate)}</td>
                          <td className="nowrap">{formatDate(invoice.paymentNotifiedDate)}</td>
                          <td>
                            <StatusPill status={invoice.status} />
                          </td>
                          <td className="nowrap">{invoice.paymentStatusLabel}</td>
                          <td className="align-right amount">
                            {formatCurrency(invoice.amount, invoice.currency)}
                          </td>
                          <td className="align-right amount">
                            {formatCurrency(invoice.paidAmount, invoice.currency)}
                          </td>
                          <td className="align-right amount">
                            {formatCurrency(invoice.unpaidAmount, invoice.currency)}
                          </td>
                          <td className="align-right nowrap">
                            <div className="inline" style={{ gap: 6, justifyContent: 'flex-end' }}>
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                onClick={() => startEditSending(invoice)}
                              >
                                編集
                              </button>
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                onClick={() => {
                                  setSelectedInvoiceId(invoice.id);
                                  setMessage(null);
                                  setError(null);
                                }}
                              >
                                詳細
                              </button>
                              <button
                                type="button"
                                className="btn btn-danger btn-sm"
                                onClick={() => {
                                  setDeletingInvoice(invoice);
                                  setMessage(null);
                                  setError(null);
                                }}
                              >
                                削除
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )
          ) : null}
      </section>

      {deletingInvoice ? (
        <div
          className="app-modal-backdrop confirm-dialog-backdrop"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !deleteMutation.isPending) setDeletingInvoice(null);
          }}
        >
          <section className="app-modal confirm-dialog" role="alertdialog" aria-modal="true" aria-labelledby="delete-invoice-title">
            <div className="confirm-dialog-icon" aria-hidden="true">!</div>
            <h2 id="delete-invoice-title">請求を削除しますか？</h2>
            <p>
              請求 <strong>{deletingInvoice.invoiceNo}</strong> と関連する請求明細・入金記録を一覧から削除します。
              この操作は画面から元に戻せません。
            </p>
            <div className="app-modal-actions confirm-dialog-actions">
              <button type="button" className="btn btn-secondary" disabled={deleteMutation.isPending} onClick={() => setDeletingInvoice(null)}>
                キャンセル
              </button>
              <button type="button" className="btn btn-danger" disabled={deleteMutation.isPending} onClick={() => deleteMutation.mutate(deletingInvoice.id)}>
                {deleteMutation.isPending ? '削除中…' : '削除する'}
              </button>
            </div>
          </section>
        </div>
      ) : null}

      {editingSendingId ? (
        <div
          className="app-modal-backdrop"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !updateSendingMutation.isPending) {
              setEditingSendingId(null);
            }
          }}
        >
          <form
            className="app-modal app-modal-wide billing-sending-drawer"
            role="dialog"
            aria-modal="true"
            aria-labelledby="billing-sending-title"
            onSubmit={(event) => {
              event.preventDefault();
              updateSendingMutation.mutate();
            }}
          >
            <div className="app-modal-header billing-sending-header">
              <div>
                <h2 id="billing-sending-title">
                  {invoices.find((inv) => inv.id === editingSendingId)?.invoiceNo ?? ''} の送付・入金情報編集
                </h2>
                <p>請求書の送付情報と入金内容をまとめて更新します。</p>
              </div>
              <button
                type="button"
                className="app-modal-close"
                disabled={updateSendingMutation.isPending}
                onClick={() => setEditingSendingId(null)}
                aria-label="編集を閉じる"
              >
                ×
              </button>
            </div>
            <div className="billing-sending-body">
              {sendingError ? <ErrorAlert error={sendingError} /> : null}
              <section className="billing-sending-section">
                <h3>送付・入金情報</h3>
                <div className="form-grid">
                  <div className="field">
                    <label htmlFor="sendingInvoiceAmount">請求額（税込）</label>
                    <input
                      id="sendingInvoiceAmount"
                      type="number"
                      min="1"
                      step="1"
                      value={sendingInvoiceAmount}
                      onChange={(event) => setSendingInvoiceAmount(event.target.value)}
                      required
                    />
                  </div>
                  <div className="field">
                    <div className="billing-date-label-row">
                      <label htmlFor="sendingSentDate">送付日</label>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        disabled={!sentDate}
                        title={sentDate ? '送付日を基準に日付を設定します' : '先に送付日を入力してください'}
                        onClick={() => {
                          setPaymentAlertDate(addInputDays(sentDate, 10));
                          setSendingDueDate(addInputDays(sentDate, 14));
                        }}
                      >
                        自動計算
                      </button>
                    </div>
                    <input id="sendingSentDate" type="date" value={sentDate} onChange={(event) => setSentDate(event.target.value)} />
                  </div>
                  <div className="field">
                    <label htmlFor="sendingMethod">送付方法</label>
                    <OptionSelect id="sendingMethod" listKey="invoice_send_method" value={sendMethod} onChange={setSendMethod} />
                  </div>
                  <div className="field">
                    <label htmlFor="sendingDueDate">支払期限（空で送付日設定時は +14日）</label>
                    <input id="sendingDueDate" type="date" value={sendingDueDate} onChange={(event) => setSendingDueDate(event.target.value)} />
                  </div>
                  <div className="field">
                    <label htmlFor="sendingPaymentAlert">アラート日</label>
                    <input id="sendingPaymentAlert" type="date" value={paymentAlertDate} onChange={(event) => setPaymentAlertDate(event.target.value)} />
                  </div>
                  <div className="field">
                    <label htmlFor="sendingPaymentNotified">入金通知日</label>
                    <input id="sendingPaymentNotified" type="date" value={paymentNotifiedDate} onChange={(event) => setPaymentNotifiedDate(event.target.value)} />
                  </div>
                  <div className="field span-2">
                    <label htmlFor="sendingDocUrl">請求書リンク（http/https）</label>
                    <input id="sendingDocUrl" type="url" value={documentUrl} onChange={(event) => setDocumentUrl(event.target.value)} placeholder="https://..." />
                  </div>
                </div>
              </section>
              <section className="billing-sending-section billing-payment-entry-section">
                <h3>入金記載</h3>
                <div className="form-grid">
                  <div className="field">
                    <label htmlFor="sendingPaidDate">入金日</label>
                    <input
                      id="sendingPaidDate"
                      type="date"
                      value={sendingPaidDate}
                      onChange={(event) => setSendingPaidDate(event.target.value)}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="sendingPaidAmount">入金金額</label>
                    <input
                      id="sendingPaidAmount"
                      type="number"
                      min="0"
                      step="1"
                      value={sendingPaidAmount}
                      onChange={(event) => setSendingPaidAmount(event.target.value)}
                      placeholder="0"
                    />
                  </div>
                  <div className="field span-2">
                    <label htmlFor="sendingPaymentStatus">入金状態</label>
                    <select
                      id="sendingPaymentStatus"
                      value={sendingPaymentStatus}
                      onChange={(event) => setSendingPaymentStatus(event.target.value as PaymentStatus)}
                    >
                      {PAYMENT_STATUS_OPTIONS.map((option) => (
                        <option key={option.value} value={option.value}>{option.label}</option>
                      ))}
                    </select>
                  </div>
                </div>
              </section>
              <section className="billing-sending-section">
                <h3>入金履歴</h3>
                {editingInvoiceQuery.isLoading ? <LoadingState /> : null}
                {editingInvoiceQuery.isError ? <ErrorAlert error={editingInvoiceQuery.error} /> : null}
                {editingInvoiceQuery.data ? (
                  <div className="table-wrap">
                    <table className="data-table">
                      <thead><tr><th>入金日</th><th className="align-right">入金額</th><th>入金方法</th><th className="align-right">手数料</th></tr></thead>
                      <tbody>
                        {editingInvoiceQuery.data.payments.length === 0 ? (
                          <tr><td colSpan={4} className="subtle">入金履歴はありません</td></tr>
                        ) : editingInvoiceQuery.data.payments.map((payment) => (
                          <tr key={payment.id}>
                            <td>{formatDate(payment.paidDate)}</td>
                            <td className="align-right amount">{formatCurrency(payment.paidAmount, payment.currency)}</td>
                            <td>{payment.method ?? '—'}</td>
                            <td className="align-right">{payment.fee ? formatCurrency(payment.fee, payment.currency) : '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : null}
              </section>
            </div>
            <div className="app-modal-actions billing-sending-actions">
              <button type="button" className="btn btn-secondary" disabled={updateSendingMutation.isPending} onClick={() => setEditingSendingId(null)}>
                キャンセル
              </button>
              <button type="submit" className="btn btn-primary" disabled={updateSendingMutation.isPending}>
                {updateSendingMutation.isPending ? '更新中…' : '送付・入金情報を保存'}
              </button>
            </div>
          </form>
        </div>
      ) : null}

      {selectedInvoiceId ? (
        <div className="app-modal-backdrop" role="presentation" onMouseDown={(event)=>{if(event.target===event.currentTarget)setSelectedInvoiceId('')}}>
        <section className="app-modal app-modal-wide billing-detail-modal" role="dialog" aria-modal="true" aria-labelledby="invoice-detail-title">
          <div className="inline" style={{ justifyContent: 'space-between' }}>
            <h2 id="invoice-detail-title" className="section-title" style={{ marginBottom: 0 }}>
              請求詳細
            </h2>
            <div className="inline">
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setHistoryInvoiceId(selectedInvoiceId)}>
                請求履歴
              </button>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setSelectedInvoiceId('')}>
                閉じる
              </button>
            </div>
          </div>
          {invoiceDetailQuery.isLoading ? <LoadingState /> : null}
          {invoiceDetailQuery.isError ? <ErrorAlert error={invoiceDetailQuery.error} /> : null}
          {invoiceDetailQuery.data ? (
            <>
              <div className="info-grid" style={{ marginTop: 16 }}>
                <div className="info-item">
                  <span className="info-label">請求番号</span>
                  <span className="info-value mono">{invoiceDetailQuery.data.invoiceNo}</span>
                </div>
                <div className="info-item">
                  <span className="info-label">顧客</span>
                  <span className="info-value">{invoiceDetailQuery.data.customerName}</span>
                </div>
                <div className="info-item">
                  <span className="info-label">状態</span>
                  <span className="info-value">
                    <StatusPill status={invoiceDetailQuery.data.status} />
                  </span>
                </div>
                <div className="info-item">
                  <span className="info-label">請求金額（税込）</span>
                  <span className="info-value">
                    {formatCurrency(
                      invoiceDetailQuery.data.amount,
                      invoiceDetailQuery.data.currency,
                    )}
                  </span>
                </div>
                <div className="info-item">
                  <span className="info-label">入金済</span>
                  <span className="info-value">
                    {formatCurrency(
                      invoiceDetailQuery.data.paidAmount,
                      invoiceDetailQuery.data.currency,
                    )}
                  </span>
                </div>
                <div className="info-item">
                  <span className="info-label">未入金額（動的算出）</span>
                  <span className="info-value" style={{ color: '#9A2B1F' }}>
                    {formatCurrency(
                      invoiceDetailQuery.data.unpaidAmount,
                      invoiceDetailQuery.data.currency,
                    )}
                  </span>
                </div>
                {invoiceDetailQuery.data.salesOrderIds && invoiceDetailQuery.data.salesOrderIds.length > 0 && (
                  <div className="info-item">
                    <span className="info-label">対象受注</span>
                    <div className="inline" style={{ gap: 6, marginTop: 4 }}>
                      {invoiceDetailQuery.data.salesOrderIds.map((sId) => (
                        <Link
                          key={sId}
                          to={`/orders/${sId}`}
                          className="btn btn-secondary btn-sm"
                          style={{ textDecoration: 'none' }}
                        >
                          受注詳細を開く ↗
                        </Link>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <section style={{ marginTop: 20 }}>
                <div className="inline" style={{ justifyContent: 'space-between' }}>
                  <h3 className="section-title" style={{ marginBottom: 0 }}>請求書</h3>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={generateDocumentMutation.isPending}
                    onClick={() => generateDocumentMutation.mutate()}
                  >
                    {generateDocumentMutation.isPending ? '作成中…' : '請求書を作成'}
                  </button>
                </div>
                {documentsQuery.data?.items.length ? (
                  <div className="table-wrap" style={{ marginTop: 8 }}>
                    <table className="data-table">
                      <thead><tr><th>版番号</th><th>作成日時</th><th>作成理由</th><th>状態</th><th /></tr></thead>
                      <tbody>
                        {documentsQuery.data.items.map((document) => (
                          <tr key={document.id}>
                            <td className="mono">v{document.versionNo}</td>
                            <td>{new Date(document.generatedAt).toLocaleString('ja-JP')}</td>
                            <td>{document.generationNote ?? '—'}</td>
                            <td>{document.isActive ? '有効' : '旧版'}</td>
                            <td className="align-right">
                              <Link to={`/billing/${selectedInvoiceId}/document/${document.id}`} target="_blank" className="btn btn-secondary btn-sm">
                                印刷
                              </Link>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : <p className="subtle" style={{ marginTop: 6 }}>帳票版はまだ作成されていません。</p>}
              </section>

              <section style={{ marginTop: 20 }}>
                <h3 className="section-title">送付記録</h3>
                <div className="form-grid three">
                  <div className="field"><label htmlFor="sendHistoryAt">送付日時</label><input id="sendHistoryAt" type="datetime-local" value={sendHistoryAt} onChange={(event) => setSendHistoryAt(event.target.value)} /></div>
                  <div className="field"><label htmlFor="sendHistoryMethod">送付方法</label><OptionSelect id="sendHistoryMethod" listKey="invoice_send_method" value={sendHistoryMethod} onChange={setSendHistoryMethod} /></div>
                  <div className="field"><label htmlFor="sendHistoryDestination">宛先</label><input id="sendHistoryDestination" type="text" value={sendHistoryDestination} onChange={(event) => setSendHistoryDestination(event.target.value)} placeholder="メールアドレス等" /></div>
                  <div className="field"><label htmlFor="sendHistoryNote">メモ</label><input id="sendHistoryNote" type="text" value={sendHistoryNote} onChange={(event) => setSendHistoryNote(event.target.value)} placeholder="再送理由等" /></div>
                </div>
                <div className="inline" style={{ justifyContent: 'flex-end', marginTop: 8 }}>
                  <button type="button" className="btn btn-secondary btn-sm" disabled={addSendHistoryMutation.isPending} onClick={() => addSendHistoryMutation.mutate()}>
                    {addSendHistoryMutation.isPending ? '追加中…' : '送付記録を追加'}
                  </button>
                </div>
                {sendHistoryQuery.data?.items.length ? (
                  <div className="table-wrap" style={{ marginTop: 8 }}>
                    <table className="data-table">
                      <thead><tr><th>送付日時</th><th>送付方法</th><th>宛先</th><th>メモ</th></tr></thead>
                      <tbody>
                        {sendHistoryQuery.data.items.map((history) => (
                          <tr key={history.id}>
                            <td>{new Date(history.sentAt).toLocaleString('ja-JP')}</td>
                            <td>{history.sendMethod ?? '—'}</td>
                            <td>{history.destination ?? '—'}</td>
                            <td>{history.note ?? '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : <p className="subtle" style={{ marginTop: 6 }}>送付記録はまだありません。</p>}
              </section>

              <div className="table-wrap" style={{ marginTop: 20 }}>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>請求明細（税抜）</th>
                      <th className="align-right">数量</th>
                      <th className="align-right">金額</th>
                    </tr>
                  </thead>
                  <tbody>
                    {invoiceDetailQuery.data.lines.map((line) => (
                      <tr key={line.id}>
                        <td>{line.productName ?? '—'}</td>
                        <td className="align-right">{formatNumber(line.quantity ?? 0)}</td>
                        <td className="align-right amount">
                          {formatCurrency(line.amount, line.currency)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="table-wrap" style={{ marginTop: 20 }}>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>入金日</th>
                      <th className="align-right">入金額</th>
                      <th>方法</th>
                      <th className="align-right">手数料</th>
                    </tr>
                  </thead>
                  <tbody>
                    {invoiceDetailQuery.data.payments.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="subtle">
                          入金はまだありません
                        </td>
                      </tr>
                    ) : (
                      invoiceDetailQuery.data.payments.map((payment) => (
                        <tr key={payment.id}>
                          <td className="nowrap">{formatDate(payment.paidDate)}</td>
                          <td className="align-right amount">
                            {formatCurrency(payment.paidAmount, payment.currency)}
                          </td>
                          <td>{payment.method ?? '—'}</td>
                          <td className="align-right">
                            {payment.fee ? formatCurrency(payment.fee, payment.currency) : '—'}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              {invoiceDetailQuery.data.status !== '入金済' ? (
                <>
                  <h3 className="section-title" style={{ marginTop: 16 }}>
                    入金を登録
                  </h3>
                  <div className="form-grid three">
                    <div className="field">
                      <label htmlFor="paidAmount">入金額</label>
                      <input
                        id="paidAmount"
                        type="number"
                        min={0}
                        value={paidAmount}
                        onChange={(event) => setPaidAmount(Number(event.target.value))}
                      />
                    </div>
                    <div className="field">
                      <label htmlFor="paidDate">入金日</label>
                      <input
                        id="paidDate"
                        type="date"
                        value={paidDate}
                        onChange={(event) => setPaidDate(event.target.value)}
                      />
                    </div>
                    <div className="field">
                      <label htmlFor="method">入金方法</label>
                      <OptionSelect
                        id="method"
                        listKey="TransferMethod"
                        value={method}
                        onChange={(value) => setMethod(value ?? '')}
                        emptyLabel="入金方法を選択"
                        required
                      />
                    </div>
                    <div className="field">
                      <label htmlFor="fee">振込手数料</label>
                      <input
                        id="fee"
                        type="number"
                        min={0}
                        value={fee}
                        onChange={(event) => setFee(Number(event.target.value))}
                      />
                    </div>
                  </div>
                  <div className="inline" style={{ justifyContent: 'flex-end', marginTop: 16 }}>
                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={paymentMutation.isPending}
                      onClick={submitPayment}
                    >
                      {paymentMutation.isPending ? '登録中…' : '入金を登録'}
                    </button>
                  </div>
                </>
              ) : (
                <div className="alert alert-success" style={{ marginTop: 20 }}>
                  入金済みです。受注は完了ステータスに遷移しています。
                </div>
              )}
            </>
          ) : null}
        </section></div>
      ) : null}

      {historyInvoiceId ? (
        <div className="app-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setHistoryInvoiceId(''); }}>
          <section className="app-modal billing-history-modal" role="dialog" aria-modal="true" aria-labelledby="invoice-history-title">
            <div className="inline" style={{ justifyContent: 'space-between' }}>
              <h2 id="invoice-history-title" className="section-title" style={{ marginBottom: 0 }}>請求履歴</h2>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setHistoryInvoiceId('')}>閉じる</button>
            </div>
            {amountHistoryQuery.isLoading ? <LoadingState /> : null}
            {amountHistoryQuery.isError ? <ErrorAlert error={amountHistoryQuery.error} /> : null}
            {amountHistoryQuery.data?.length === 0 ? <p className="empty-state">請求額の変更履歴はありません。</p> : null}
            {amountHistoryQuery.data && amountHistoryQuery.data.length > 0 ? (
              <div className="table-wrap" style={{ marginTop: 16 }}>
                <table className="data-table">
                  <thead><tr><th>変更日時</th><th className="align-right">変更前</th><th className="align-right">変更後</th><th>変更者</th></tr></thead>
                  <tbody>
                    {amountHistoryQuery.data.map((history) => (
                      <tr key={history.id}>
                        <td>{new Date(history.changedAt).toLocaleString('ja-JP')}</td>
                        <td className="align-right">{formatCurrency(history.previousAmount, history.currency)}</td>
                        <td className="align-right">{formatCurrency(history.newAmount, history.currency)}</td>
                        <td>{history.changedBy ?? '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}
          </section>
        </div>
      ) : null}
    </main>
  );
}
