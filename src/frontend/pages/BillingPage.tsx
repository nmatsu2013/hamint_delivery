import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { PageHeader } from '../components/elements/PageHeader';
import { OptionSelect } from '../components/elements/OptionSelect';
import { StatusPill } from '../components/elements/StatusPill';
import { ErrorAlert, LoadingState, SuccessAlert } from '../components/elements/StateViews';
import { CsvTransferButtons } from '../components/CsvTransferButtons';
import {
  createInvoice,
  createMonthlyInvoice,
  getInvoice,
  getInvoices,
  recordPayment,
  updateInvoiceSending,
} from '../features/billing/api/billingApi';
import { getCustomers } from '../features/master/api/masterApi';
import { getSalesOrders } from '../features/salesOrders/api/salesOrdersApi';
import { formatCurrency, formatDate, formatNumber, todayInputValue } from '../lib/format';
import { downloadCsv, required, type CsvRow } from '../lib/csv';
import type { InvoiceSummary } from '../types/api';

export function BillingPage() {
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();

  const [orderId, setOrderId] = useState(searchParams.get('orderId') ?? '');
  const [invoiceDate, setInvoiceDate] = useState(todayInputValue());
  const [dueDate, setDueDate] = useState('');
  const [selectedInvoiceId, setSelectedInvoiceId] = useState(searchParams.get('invoiceId') ?? '');
  const [paidAmount, setPaidAmount] = useState(0);
  const [paidDate, setPaidDate] = useState(todayInputValue());
  const [method, setMethod] = useState('銀行振込');
  const [fee, setFee] = useState(0);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);

  // 絞り込みステート
  const [filterType, setFilterType] = useState<'' | 'per_order' | 'monthly'>('');
  const [filterMonth, setFilterMonth] = useState('');
  const [filterUnsent, setFilterUnsent] = useState(false);

  // 月締め請求作成ステート
  const [monthlyCustomerId, setMonthlyCustomerId] = useState('');
  const [monthlyBillingMonth, setMonthlyBillingMonth] = useState(todayInputValue().slice(0, 7));
  const [monthlyInvoiceDate, setMonthlyInvoiceDate] = useState(todayInputValue());

  // 送付情報編集ステート
  const [editingSendingId, setEditingSendingId] = useState<string | null>(null);
  const [editingOriginalDueDate, setEditingOriginalDueDate] = useState<string | null>(null);
  const [sentDate, setSentDate] = useState('');
  const [sendMethod, setSendMethod] = useState<string | null>(null);
  const [documentUrl, setDocumentUrl] = useState('');
  const [paymentNotifiedDate, setPaymentNotifiedDate] = useState('');
  const [sendingDueDate, setSendingDueDate] = useState('');
  const [sendingError, setSendingError] = useState<unknown>(null);

  const invoicesQuery = useQuery({
    queryKey: ['invoices', filterType, filterMonth, filterUnsent],
    queryFn: () =>
      getInvoices({
        invoiceType: filterType || undefined,
        billingMonth: filterMonth || undefined,
        unsent: filterUnsent ? true : undefined,
      }),
  });
  const invoices = invoicesQuery.data?.items ?? [];
  const ordersForBillingQuery = useQuery({
    queryKey: ['sales-orders', 'for-billing'],
    queryFn: () => getSalesOrders({ limit: 200 }),
  });
  const customersQuery = useQuery({
    queryKey: ['customers'],
    queryFn: getCustomers,
  });
  const monthlyCustomers = (customersQuery.data?.items ?? []).filter(
    (c) => c.billingCycle === 'monthly',
  );
  const today = todayInputValue();
  const invoiceDetailQuery = useQuery({
    queryKey: ['invoice', selectedInvoiceId],
    queryFn: () => getInvoice(selectedInvoiceId),
    enabled: Boolean(selectedInvoiceId),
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
    mutationFn: () => {
      if (!editingSendingId) throw new Error('請求が選択されていません');
      const nextDueDate =
        sendingDueDate !== ''
          ? sendingDueDate
          : editingOriginalDueDate === null
            ? undefined
            : null;
      return updateInvoiceSending(editingSendingId, {
        sentDate: sentDate || null,
        sendMethod,
        documentUrl: documentUrl || null,
        paymentNotifiedDate: paymentNotifiedDate || null,
        dueDate: nextDueDate,
      });
    },
    onSuccess: (invoice) => {
      setMessage(`請求 ${invoice.invoiceNo} の送付情報を更新しました`);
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
    setSentDate(inv.sentDate ?? '');
    setSendMethod(inv.sendMethod);
    setDocumentUrl(inv.documentUrl ?? '');
    setPaymentNotifiedDate(inv.paymentNotifiedDate ?? '');
    setSendingDueDate(inv.dueDate ?? '');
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
    });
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
    paymentMutation.mutate();
  };

  const exportCsv=async()=>{const exportItems=(await getInvoices({invoiceType:filterType||undefined,billingMonth:filterMonth||undefined,unsent:filterUnsent?true:undefined,limit:200,offset:0})).items;const details=await Promise.all(exportItems.map(inv=>getInvoice(inv.id)));downloadCsv(`invoices-${todayInputValue()}.csv`,['invoice_type','sales_order_id','customer_id','billing_month','invoice_date','due_date'],details.map(inv=>({invoice_type:inv.invoiceType,sales_order_id:inv.salesOrderIds[0]??'',customer_id:inv.customerId,billing_month:inv.billingMonth??'',invoice_date:inv.invoiceDate,due_date:inv.dueDate??''})))};
  const importCsv=async(rows:CsvRow[])=>{for(let index=0;index<rows.length;index+=1){const row=rows[index];const type=row.invoice_type||'per_order';if(type==='monthly')await createMonthlyInvoice({customerId:required(row,'customer_id',index+2),billingMonth:required(row,'billing_month',index+2),invoiceDate:row.invoice_date||undefined});else await createInvoice({salesOrderId:required(row,'sales_order_id',index+2),invoiceDate:row.invoice_date||undefined,dueDate:row.due_date||undefined})}invalidate()};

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
      <section className="card card-pad">
          <h2 className="section-title">請求を作成（受注単位・前請求）</h2>
          <div className="form-grid">
            <div className="field span-2">
              <label htmlFor="billingOrder">受注（取消以外）</label>
              <select
                id="billingOrder"
                value={orderId}
                onChange={(event) => setOrderId(event.target.value)}
              >
                <option value="">選択してください</option>
                {(ordersForBillingQuery.data?.items ?? [])
                  .filter((o) => o.status !== '取消')
                  .map((order) => (
                  <option key={order.id} value={order.id}>
                    {order.orderNo}：{order.customerName}（
                    {formatCurrency(order.totalAmount, order.currency)}）
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="invoiceDate">請求日</label>
              <input
                id="invoiceDate"
                type="date"
                value={invoiceDate}
                onChange={(event) => setInvoiceDate(event.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="dueDate">支払期限（送付前は空でも可）</label>
              <input
                id="dueDate"
                type="date"
                value={dueDate}
                onChange={(event) => setDueDate(event.target.value)}
              />
            </div>
          </div>
          <div className="inline" style={{ justifyContent: 'space-between', marginTop: 16 }}>
            <span className="subtle">
              税抜合計に10%の消費税を加算し、請求明細は税抜で保存します。
            </span>
            <button
              type="button"
              className="btn btn-primary"
              disabled={createMutation.isPending}
              onClick={submitInvoice}
            >
              {createMutation.isPending ? '作成中…' : '請求を作成'}
            </button>
          </div>
      </section>

      <section className="card card-pad">
        <h2 className="section-title">月締め請求を作成</h2>
        <div className="form-grid three">
          <div className="field">
            <label htmlFor="monthlyCustomer">月締め顧客</label>
            <select
              id="monthlyCustomer"
              value={monthlyCustomerId}
              onChange={(event) => setMonthlyCustomerId(event.target.value)}
            >
              <option value="">選択してください</option>
              {monthlyCustomers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.customerCode}：{c.clinicName}（{c.closingDay === 31 ? '末締め' : `${c.closingDay}日締め`}）
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="monthlyBillingMonth">対象月</label>
            <input
              id="monthlyBillingMonth"
              type="month"
              value={monthlyBillingMonth}
              onChange={(event) => setMonthlyBillingMonth(event.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="monthlyInvoiceDate">請求日</label>
            <input
              id="monthlyInvoiceDate"
              type="date"
              value={monthlyInvoiceDate}
              onChange={(event) => setMonthlyInvoiceDate(event.target.value)}
            />
          </div>
        </div>
        <div className="inline" style={{ justifyContent: 'flex-end', marginTop: 16 }}>
          <button
            type="button"
            className="btn btn-primary"
            disabled={createMonthlyMutation.isPending}
            onClick={() => {
              setMessage(null);
              setError(null);
              if (!monthlyCustomerId || !monthlyBillingMonth) {
                setError(new Error('月締め顧客と対象月を選択してください'));
                return;
              }
              createMonthlyMutation.mutate({
                customerId: monthlyCustomerId,
                billingMonth: monthlyBillingMonth,
                invoiceDate: monthlyInvoiceDate || undefined,
              });
            }}
          >
            {createMonthlyMutation.isPending ? '作成中…' : '月締め請求を作成'}
          </button>
        </div>
      </section>

      <section className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">請求一覧</h2>
              <p className="card-subtitle">未入金額は請求金額 − 入金合計で算出します。アラート日を過ぎて未入金の行は赤く強調されます。</p>
            </div>
            <div className="inline" style={{ gap: 10 }}>
              <select
                aria-label="請求区分"
                value={filterType}
                onChange={(event) => setFilterType(event.target.value as '' | 'per_order' | 'monthly')}
                style={{ padding: '6px 10px', borderRadius: 8, border: '1px solid #cbd6e2' }}
              >
                <option value="">すべての区分</option>
                <option value="per_order">受注単位</option>
                <option value="monthly">月締め</option>
              </select>
              <input
                type="month"
                aria-label="対象月で絞り込み"
                value={filterMonth}
                onChange={(event) => setFilterMonth(event.target.value)}
                style={{ padding: '6px 10px', borderRadius: 8, border: '1px solid #cbd6e2' }}
              />
              <label className="inline" style={{ gap: 6, fontSize: 14 }}>
                <input
                  type="checkbox"
                  checked={filterUnsent}
                  onChange={(event) => setFilterUnsent(event.target.checked)}
                />
                未送付のみ
              </label>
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
              <div className="empty-state">請求はまだありません</div>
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
                      <th>アラート日</th>
                      <th>支払期限</th>
                      <th>入金通知日</th>
                      <th>状態</th>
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
                          <td className="nowrap" style={overdueAlert ? { color: '#b91c1c', fontWeight: 700 } : undefined}>
                            {formatDate(invoice.paymentAlertDate)}
                          </td>
                          <td className="nowrap">{formatDate(invoice.dueDate)}</td>
                          <td className="nowrap">{formatDate(invoice.paymentNotifiedDate)}</td>
                          <td>
                            <StatusPill status={invoice.status} />
                          </td>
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
                  {invoices.find((inv) => inv.id === editingSendingId)?.invoiceNo ?? ''} の送付情報編集
                </h2>
                <p>請求書の送付日・送付方法・支払期限を更新します。</p>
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
                    <label htmlFor="sendingSentDate">送付日</label>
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
                    <label htmlFor="sendingPaymentNotified">入金通知日</label>
                    <input id="sendingPaymentNotified" type="date" value={paymentNotifiedDate} onChange={(event) => setPaymentNotifiedDate(event.target.value)} />
                  </div>
                  <div className="field span-2">
                    <label htmlFor="sendingDocUrl">請求書リンク（http/https）</label>
                    <input id="sendingDocUrl" type="url" value={documentUrl} onChange={(event) => setDocumentUrl(event.target.value)} placeholder="https://..." />
                  </div>
                </div>
              </section>
            </div>
            <div className="app-modal-actions billing-sending-actions">
              <button type="button" className="btn btn-secondary" disabled={updateSendingMutation.isPending} onClick={() => setEditingSendingId(null)}>
                キャンセル
              </button>
              <button type="submit" className="btn btn-primary" disabled={updateSendingMutation.isPending}>
                {updateSendingMutation.isPending ? '更新中…' : '変更を保存'}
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
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setSelectedInvoiceId('')}
            >
              閉じる
            </button>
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
                      <input
                        id="method"
                        type="text"
                        value={method}
                        onChange={(event) => setMethod(event.target.value)}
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
    </main>
  );
}
