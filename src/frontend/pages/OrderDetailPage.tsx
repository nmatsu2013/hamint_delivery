import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { PageHeader } from '../components/elements/PageHeader';
import { OptionSelect } from '../components/elements/OptionSelect';
import { StatusPill } from '../components/elements/StatusPill';
import { ErrorAlert, LoadingState, SuccessAlert } from '../components/elements/StateViews';
import { ProgressStepper } from '../features/salesOrders/components/ProgressStepper';
import { OrderLinesEditor } from '../features/salesOrders/components/OrderLinesEditor';
import { OrderPurchaseOrdersPanel } from '../features/purchaseOrders/components/OrderPurchaseOrdersPanel';
import { OrderShipmentsPanel } from '../features/shipments/components/OrderShipmentsPanel';
import { OrderHistoryPanel } from '../features/salesOrders/components/OrderHistoryPanel';
import {
  addOrderStatusNote,
  cancelSalesOrder,
  deleteOrderStatusNote,
  getSalesOrderDetail,
  updateSalesOrderManagement,
} from '../features/salesOrders/api/salesOrdersApi';
import { cancelPayment, createInvoice, previewInvoice, recordPayment, updateInvoiceSending, updatePayment } from '../features/billing/api/billingApi';
import { formatCurrency, formatDate, formatNumber, todayInputValue } from '../lib/format';
import type { Invoice } from '../types/api';

interface OrderDetailPageProps {
  orderId?: string;
  embedded?: boolean;
  onClose?: () => void;
}

function addInputDays(value: string, days: number): string {
  const date = new Date(`${value}T00:00:00`);
  date.setDate(date.getDate() + days);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function OrderDetailPage({ orderId, embedded = false, onClose }: OrderDetailPageProps = {}) {
  const { id: routeId } = useParams<{ id: string }>();
  const id = orderId ?? routeId;
  const queryClient = useQueryClient();
  const [message, setMessage] = useState<string | null>(null);
  const [showCancelConfirm, setShowCancelConfirm] = useState(false);

  // 請求作成ステート
  const [showInvoiceForm, setShowInvoiceForm] = useState(false);
  const [invoiceDate, setInvoiceDate] = useState(todayInputValue());
  const [invoiceCurrency, setInvoiceCurrency] = useState<'JPY' | 'USD' | 'KRW'>('JPY');
  const [applyAnnualDiscount, setApplyAnnualDiscount] = useState(false);
  const [dueDate, setDueDate] = useState(() => {
    const date = new Date();
    date.setDate(date.getDate() + 14);
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  });
  const [dueDateTouched, setDueDateTouched] = useState(false);
  const [invoiceError, setInvoiceError] = useState<unknown>(null);
  const [editingInvoiceId, setEditingInvoiceId] = useState<string | null>(null);
  const [invoiceEditAmount, setInvoiceEditAmount] = useState('');
  const [invoiceEditDueDate, setInvoiceEditDueDate] = useState('');
  const [invoiceEditReason, setInvoiceEditReason] = useState('');

  // 入金登録ステート
  const [payingInvoiceId, setPayingInvoiceId] = useState<string | null>(null);
  const [paidAmount, setPaidAmount] = useState<number>(0);
  const [paidDate, setPaidDate] = useState(todayInputValue());
  const [paymentMethod, setPaymentMethod] = useState('銀行振込');
  const [paymentFee, setPaymentFee] = useState<number>(0);
  const [paymentError, setPaymentError] = useState<unknown>(null);
  const [editingPayment, setEditingPayment] = useState<{
    invoiceId: string;
    paymentId: string;
    paidAmount: string;
    paidDate: string;
    method: string;
    fee: string;
    reason: string;
  } | null>(null);

  // 運用情報編集ステート
  const [editingManagement, setEditingManagement] = useState(false);
  const [salesRep, setSalesRep] = useState<string | null>(null);
  const [orderChannel, setOrderChannel] = useState<string | null>(null);
  const [dealType, setDealType] = useState<string | null>(null);
  const [billingNote, setBillingNote] = useState('');
  const [lineEdits, setLineEdits] = useState<
    Record<
      string,
      {
        orderUnit: string | null;
        pieceQty: string;
        productNote: string;
      }
    >
  >({});
  const [managementError, setManagementError] = useState<unknown>(null);

  // 経過メモステート
  const [noteDate, setNoteDate] = useState(todayInputValue());
  const [noteContent, setNoteContent] = useState('');
  const [noteError, setNoteError] = useState<unknown>(null);

  const detailQuery = useQuery({
    queryKey: ['sales-order-detail', id],
    queryFn: () => getSalesOrderDetail(id as string),
    enabled: Boolean(id),
  });
  const invoicePreviewQuery = useQuery({
    queryKey: ['invoice-preview', id, invoiceDate, invoiceCurrency, applyAnnualDiscount],
    queryFn: () => previewInvoice({ salesOrderId: id as string, invoiceDate: invoiceDate || undefined, currency: invoiceCurrency, applyAnnualQuantityDiscount: applyAnnualDiscount }),
    enabled: Boolean(id && showInvoiceForm && invoiceDate),
    retry: false,
  });

  const cancelMutation = useMutation({
    mutationFn: () => cancelSalesOrder(id as string),
    onSuccess: () => {
      setMessage('受注を取消しました');
      setShowCancelConfirm(false);
      void queryClient.invalidateQueries({ queryKey: ['sales-order-detail', id] });
      void queryClient.invalidateQueries({ queryKey: ['sales-orders'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard-kpis'] });
    },
  });

  const createInvoiceMutation = useMutation({
    mutationFn: () =>
      createInvoice({
        salesOrderId: id as string,
        invoiceDate: invoiceDate || undefined,
        dueDate: dueDate || undefined,
        currency: invoiceCurrency,
        applyAnnualQuantityDiscount: applyAnnualDiscount,
      }),
    onSuccess: (newInvoice) => {
      setMessage(`請求 ${newInvoice.invoiceNo} を作成しました（税込 ${formatCurrency(newInvoice.amount, newInvoice.currency)}）`);
      setShowInvoiceForm(false);
      setInvoiceError(null);
      void queryClient.invalidateQueries({ queryKey: ['sales-order-detail', id] });
      void queryClient.invalidateQueries({ queryKey: ['sales-orders'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard-kpis'] });
      void queryClient.invalidateQueries({ queryKey: ['invoices'] });
    },
    onError: (err) => setInvoiceError(err),
  });

  const updateInvoiceMutation = useMutation({
    mutationFn: (input: { invoiceId: string; amount: number; dueDate: string | null; changeReason: string }) => {
      if (!Number.isFinite(input.amount) || input.amount <= 0) throw new Error('請求額は0より大きい金額を入力してください');
      if (!input.changeReason.trim()) throw new Error('変更理由を入力してください');
      return updateInvoiceSending(input.invoiceId, { amount: input.amount, dueDate: input.dueDate, changeReason: input.changeReason });
    },
    onSuccess: () => {
      setMessage('請求情報を変更しました');
      setEditingInvoiceId(null);
      setInvoiceError(null);
      void queryClient.invalidateQueries({ queryKey: ['sales-order-detail', id] });
      void queryClient.invalidateQueries({ queryKey: ['invoices'] });
      void queryClient.invalidateQueries({ queryKey: ['sales-orders'] });
    },
    onError: setInvoiceError,
  });

  const paymentMutation = useMutation({
    mutationFn: () => {
      if (!payingInvoiceId) throw new Error('請求が選択されていません');
      if (!paymentMethod) throw new Error('入金方法を選択してください');
      return recordPayment(payingInvoiceId, {
        paidAmount,
        paidDate,
        method: paymentMethod || undefined,
        fee: paymentFee || undefined,
      });
    },
    onSuccess: (result) => {
      setMessage(
        result.invoice.status === '入金済'
          ? `入金を登録し、請求 ${result.invoice.invoiceNo} を入金済にしました（全額消込完了・受注完了）`
          : `入金を登録しました（未入金残高 ${formatCurrency(result.invoice.unpaidAmount, result.invoice.currency)}）`,
      );
      setPayingInvoiceId(null);
      setPaymentError(null);
      void queryClient.invalidateQueries({ queryKey: ['sales-order-detail', id] });
      void queryClient.invalidateQueries({ queryKey: ['sales-orders'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard-kpis'] });
      void queryClient.invalidateQueries({ queryKey: ['invoices'] });
    },
    onError: (err) => setPaymentError(err),
  });

  const paymentCorrectionMutation = useMutation({
    mutationFn: (input: {
      invoiceId: string;
      paymentId: string;
      paidAmount: number;
      paidDate: string;
      method?: string;
      fee?: number;
      reason: string;
    }) => {
      if (!Number.isFinite(input.paidAmount) || input.paidAmount <= 0) throw new Error('入金額は0より大きい金額を入力してください');
      if (!input.paidDate) throw new Error('入金日を入力してください');
      if (!input.method) throw new Error('入金方法を選択してください');
      if (!input.reason.trim()) throw new Error('変更理由を入力してください');
      return updatePayment(input.invoiceId, input.paymentId, input);
    },
    onSuccess: () => {
      setMessage('入金情報を変更しました');
      setEditingPayment(null);
      setPaymentError(null);
      void queryClient.invalidateQueries({ queryKey: ['sales-order-detail', id] });
      void queryClient.invalidateQueries({ queryKey: ['sales-orders'] });
      void queryClient.invalidateQueries({ queryKey: ['invoices'] });
    },
    onError: setPaymentError,
  });

  const paymentCancelMutation = useMutation({
    mutationFn: (input: { invoiceId: string; paymentId: string; reason: string }) =>
      cancelPayment(input.invoiceId, input.paymentId, input.reason),
    onSuccess: () => {
      setMessage('入金情報を取消しました');
      setPaymentError(null);
      void queryClient.invalidateQueries({ queryKey: ['sales-order-detail', id] });
      void queryClient.invalidateQueries({ queryKey: ['sales-orders'] });
      void queryClient.invalidateQueries({ queryKey: ['invoices'] });
    },
    onError: setPaymentError,
  });

  const managementMutation = useMutation({
    mutationFn: () =>
      updateSalesOrderManagement(id as string, {
        salesRep,
        orderChannel,
        dealType,
        billingNote: billingNote || null,
        lines: Object.entries(lineEdits).map(([lineId, edit]) => ({
          id: lineId,
          orderUnit: edit.orderUnit,
          pieceQty: edit.pieceQty.trim() !== '' ? Number(edit.pieceQty) : null,
          productNote: edit.productNote || null,
        })),
      }),
    onSuccess: () => {
      setMessage('運用情報を更新しました');
      setEditingManagement(false);
      setManagementError(null);
      void queryClient.invalidateQueries({ queryKey: ['sales-order-detail', id] });
      void queryClient.invalidateQueries({ queryKey: ['sales-orders'] });
    },
    onError: (err) => setManagementError(err),
  });

  const addNoteMutation = useMutation({
    mutationFn: () =>
      addOrderStatusNote(id as string, {
        notedOn: noteDate || undefined,
        content: noteContent,
      }),
    onSuccess: () => {
      setMessage('経過メモを追加しました');
      setNoteContent('');
      setNoteError(null);
      void queryClient.invalidateQueries({ queryKey: ['sales-order-detail', id] });
    },
    onError: (err) => setNoteError(err),
  });

  const deleteNoteMutation = useMutation({
    mutationFn: (noteId: string) => deleteOrderStatusNote(id as string, noteId),
    onSuccess: () => {
      setMessage('経過メモを削除しました');
      void queryClient.invalidateQueries({ queryKey: ['sales-order-detail', id] });
    },
    onError: (err) => setNoteError(err),
  });

  const handleStartEditManagement = () => {
    if (!order) return;
    setSalesRep(order.salesRep);
    setOrderChannel(order.orderChannel);
    setDealType(order.dealType);
    setBillingNote(order.billingNote ?? '');
    const edits: typeof lineEdits = {};
    for (const line of order.lines) {
      edits[line.id] = {
        orderUnit: line.orderUnit,
        pieceQty: line.pieceQty !== null ? String(line.pieceQty) : '',
        productNote: line.productNote ?? '',
      };
    }
    setLineEdits(edits);
    setManagementError(null);
    setEditingManagement(true);
  };

  const handleStartPayment = (invoice: Invoice) => {
    setPayingInvoiceId(invoice.id);
    setPaidAmount(invoice.unpaidAmount);
    setPaidDate(todayInputValue());
    setPaymentMethod('銀行振込');
    setPaymentFee(0);
    setPaymentError(null);
  };

  const handleStartInvoiceEdit = (invoice: Invoice) => {
    setEditingInvoiceId(invoice.id);
    setInvoiceEditAmount(String(invoice.amount));
    setInvoiceEditDueDate(invoice.dueDate ?? '');
    setInvoiceEditReason('');
    setInvoiceError(null);
  };

  const handleStartPaymentEdit = (invoiceId: string, payment: Invoice['payments'][number]) => {
    setEditingPayment({
      invoiceId,
      paymentId: payment.id,
      paidAmount: String(payment.paidAmount),
      paidDate: payment.paidDate,
      method: payment.method ?? '銀行振込',
      fee: payment.fee === null ? '' : String(payment.fee),
      reason: '',
    });
    setPaymentError(null);
  };

  const detail = detailQuery.data;
  const order = detail?.order;

  const handleCancel = () => {
    if (!order) return;
    cancelMutation.reset();
    setShowCancelConfirm(true);
  };

  const closeCancelConfirm = () => {
    if (cancelMutation.isPending) return;
    cancelMutation.reset();
    setShowCancelConfirm(false);
  };

  return (
    <main className={embedded ? 'page order-detail-page order-detail-embedded' : 'page order-detail-page'}>
      <div className="inline" style={{ justifyContent: 'space-between' }}>
        {embedded ? (
          <button type="button" className="order-detail-close" onClick={onClose} aria-label="受注明細を閉じる">
            ×
          </button>
        ) : (
          <Link to="/orders" className="btn btn-secondary btn-sm">
            ← 受注一覧へ戻る
          </Link>
        )}
        {order ? (
          <div className="btn-row">
            <StatusPill status={order.status} />
            {order.status !== '取消' &&
            order.status !== '出荷済' &&
            order.status !== '完了' ? (
              <button
                type="button"
                className="btn btn-danger btn-sm"
                disabled={cancelMutation.isPending}
                onClick={handleCancel}
              >
                受注を取消
              </button>
            ) : null}
          </div>
        ) : null}
      </div>

      <PageHeader
        eyebrow="ORDER DETAIL"
        title={order ? `受注 ${order.orderNo}` : '受注明細'}
        description={
          order
            ? `${order.customerName ?? ''}（${order.shipToName ?? ''}）／ 受注日 ${formatDate(order.orderDate)}`
            : '受注から入金までの進み具合を確認します。'
        }
        showDate={false}
      />

      {message ? <SuccessAlert message={message} onDismiss={() => setMessage(null)} /> : null}
      {detailQuery.isLoading ? <LoadingState /> : null}
      {detailQuery.isError ? <ErrorAlert error={detailQuery.error} /> : null}

      {detail && order ? (
        <>
          <section className="card card-pad">
            <h2 className="section-title">進捗</h2>
            <ProgressStepper steps={detail.progress} />
          </section>

          <section className="card card-pad">
            <div className="inline" style={{ justifyContent: 'space-between', marginBottom: 12 }}>
              <h2 className="section-title" style={{ marginBottom: 0 }}>
                受注基本情報
              </h2>
              {order.status !== '取消' ? (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => {
                    if (editingManagement) {
                      setEditingManagement(false);
                    } else {
                      handleStartEditManagement();
                    }
                  }}
                >
                  {editingManagement ? '編集を閉じる' : '運用情報を編集'}
                </button>
              ) : null}
            </div>
            {managementError ? <ErrorAlert error={managementError} /> : null}
            {!editingManagement ? (
              <div className="info-grid">
                <Info label="顧客" value={order.customerName ?? '—'} />
                <Info label="配送先" value={order.shipToName ?? '—'} />
                <Info label="受注日" value={formatDate(order.orderDate)} />
                <Info label="受付No." value={order.receptionNo != null ? String(order.receptionNo).padStart(6, '0') : '—'} />
                <Info label="合計金額（税抜）" value={formatCurrency(order.totalAmount, order.currency)} />
                <Info label="入金状況" value={order.paymentStatus ?? '未請求'} />
                <Info label="営業担当" value={order.salesRep ?? '—'} />
                <Info label="受注方法" value={order.orderChannel ?? '—'} />
                <Info label="取引区分" value={order.dealType ?? '—'} />
                <div className="info-item" style={{ gridColumn: '1 / -1' }}>
                  <span className="info-label">請求・輸入関係の備考</span>
                  <span className="info-value" style={{ fontWeight: 400 }}>
                    {order.billingNote ?? '—'}
                  </span>
                </div>
                <div className="info-item" style={{ gridColumn: '1 / -1' }}>
                  <span className="info-label">備考</span>
                  <span className="info-value" style={{ fontWeight: 400 }}>
                    {order.note ?? '—'}
                  </span>
                </div>
              </div>
            ) : (
              <div className="stack">
                <div className="form-grid">
                  <div className="field">
                    <label>営業担当</label>
                    <OptionSelect listKey="sales_rep" value={salesRep} onChange={setSalesRep} />
                  </div>
                  <div className="field">
                    <label>受注方法</label>
                    <OptionSelect
                      listKey="order_channel"
                      value={orderChannel}
                      onChange={setOrderChannel}
                    />
                  </div>
                  <div className="field">
                    <label>取引区分</label>
                    <OptionSelect listKey="deal_type" value={dealType} onChange={setDealType} />
                  </div>
                  <div className="field span-2">
                    <label>請求・輸入関係の備考</label>
                    <input
                      type="text"
                      value={billingNote}
                      onChange={(e) => setBillingNote(e.target.value)}
                    />
                  </div>
                </div>
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>製品</th>
                        <th>単位</th>
                        <th>本数</th>
                        <th>製品に関する備考</th>
                      </tr>
                    </thead>
                    <tbody>
                      {order.lines.map((line) => {
                        const edit = lineEdits[line.id] ?? {
                          orderUnit: line.orderUnit,
                          pieceQty: line.pieceQty !== null ? String(line.pieceQty) : '',
                          productNote: line.productNote ?? '',
                        };
                        const patch = (next: Partial<typeof edit>) =>
                          setLineEdits((prev) => ({
                            ...prev,
                            [line.id]: { ...edit, ...next },
                          }));
                        return (
                          <tr key={line.id}>
                            <td>{line.productName}</td>
                            <td>
                              <OptionSelect
                                listKey="order_unit"
                                value={edit.orderUnit}
                                onChange={(val) => patch({ orderUnit: val })}
                              />
                            </td>
                            <td>
                              <input
                                type="number"
                                min={0}
                                step={1}
                                value={edit.pieceQty}
                                onChange={(e) => patch({ pieceQty: e.target.value })}
                                style={{ width: 90, padding: '6px 8px', borderRadius: 8, border: '1px solid #cbd6e2' }}
                              />
                            </td>
                            <td>
                              <input
                                type="text"
                                value={edit.productNote}
                                onChange={(e) => patch({ productNote: e.target.value })}
                                style={{ width: '100%', minWidth: 160, padding: '6px 8px', borderRadius: 8, border: '1px solid #cbd6e2' }}
                              />
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                <div className="inline" style={{ justifyContent: 'flex-end' }}>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => setEditingManagement(false)}
                  >
                    キャンセル
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={managementMutation.isPending}
                    onClick={() => managementMutation.mutate()}
                  >
                    {managementMutation.isPending ? '保存中…' : '運用情報を保存'}
                  </button>
                </div>
              </div>
            )}
          </section>

          <OrderLinesEditor order={order} />

          <section className="card">
            <div className="card-header">
              <div>
                <h2 className="card-title">請求・入金</h2>
                <p className="card-subtitle">
                  出荷済みの受注から請求を作成し、入金の消込・未入金の管理を行います
                </p>
              </div>
              <div className="btn-row">
                {detail.invoices.length === 0 && (
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => {
                      setShowInvoiceForm(!showInvoiceForm);
                      setInvoiceError(null);
                    }}
                  >
                    {showInvoiceForm ? '閉じる' : '＋ 請求を作成'}
                  </button>
                )}
                <Link className="btn btn-secondary btn-sm" to={`/billing?orderId=${order.id}`}>
                  請求一覧を開く ↗
                </Link>
              </div>
            </div>

            {invoiceError ? (
              <div className="card-pad" style={{ paddingTop: 0 }}>
                <ErrorAlert error={invoiceError} />
              </div>
            ) : null}

            {paymentError ? (
              <div className="card-pad" style={{ paddingTop: 0 }}>
                <ErrorAlert error={paymentError} />
              </div>
            ) : null}

            {showInvoiceForm && detail.invoices.length === 0 ? (
              <div
                className="card-pad"
                style={{
                  background: '#f8fafc',
                  borderTop: '1px solid var(--border-table)',
                  borderBottom: '1px solid var(--border-table)',
                }}
              >
                <h3 className="section-title">この受注の請求を作成</h3>
                <div className="form-grid">
                  <div className="field">
                    <label htmlFor="detailInvoiceDate">請求日 *</label>
                    <input
                      id="detailInvoiceDate"
                      type="date"
                      value={invoiceDate}
                      onChange={(e) => {
                        setInvoiceDate(e.target.value);
                        if (!dueDateTouched && e.target.value) setDueDate(addInputDays(e.target.value, 14));
                      }}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="detailDueDate">支払期限（初期値は請求日の14日後）</label>
                    <input
                      id="detailDueDate"
                      type="date"
                      value={dueDate}
                      onChange={(e) => { setDueDate(e.target.value); setDueDateTouched(true); }}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="detailInvoiceCurrency">請求書の通貨 *</label>
                    <select id="detailInvoiceCurrency" value={invoiceCurrency} onChange={(e) => setInvoiceCurrency(e.target.value as 'JPY' | 'USD' | 'KRW')}>
                      <option value="JPY">円（JPY）</option>
                      <option value="USD">ドル（USD）</option>
                      <option value="KRW">ウォン（KRW）</option>
                    </select>
                  </div>
                  <div className="field">
                    <label>年間数量割引</label>
                    <button type="button" className={applyAnnualDiscount ? 'btn btn-primary' : 'btn btn-secondary'} onClick={() => setApplyAnnualDiscount((value) => !value)}>
                      {applyAnnualDiscount ? '適用する（選択中）' : '年間数量割引を適用'}
                    </button>
                  </div>
                </div>
                <div className="inline" style={{ justifyContent: 'space-between', marginTop: 14 }}>
                  <span className="subtle">
                    {invoicePreviewQuery.data ? <>換算後：税抜 {formatCurrency(invoicePreviewQuery.data.subtotal, invoicePreviewQuery.data.currency)} ＋ 消費税 {formatCurrency(invoicePreviewQuery.data.tax, invoicePreviewQuery.data.currency)} ＝ <strong>{formatCurrency(invoicePreviewQuery.data.total, invoicePreviewQuery.data.currency)}</strong></> : null}
                    {invoicePreviewQuery.isError ? <>換算できません。請求日に有効なレートを確認してください。</> : null}
                    {' '}<Link to="/master?table=exchange_rates">レートマスタを開く ↗</Link>
                  </span>
                  <div className="btn-row">
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => setShowInvoiceForm(false)}
                    >
                      キャンセル
                    </button>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={createInvoiceMutation.isPending}
                      onClick={() => {
                        setInvoiceError(null);
                        createInvoiceMutation.mutate();
                      }}
                    >
                      {createInvoiceMutation.isPending ? '作成中…' : '請求を確定作成'}
                    </button>
                  </div>
                </div>
              </div>
            ) : null}

            {detail.invoices.length === 0 && !showInvoiceForm ? (
              <div className="empty-state">
                <p>請求はまだありません</p>
                {order.lines.some((l) => l.lineStatus !== '取消') ? (
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    style={{ marginTop: 10 }}
                    onClick={() => {
                      setShowInvoiceForm(true);
                      setInvoiceError(null);
                    }}
                  >
                    ＋ 請求を作成する
                  </button>
                ) : null}
              </div>
            ) : null}

            {detail.invoices.length > 0 ? (
              <div className="stack" style={{ padding: '0 0 16px' }}>
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>請求番号</th>
                        <th>請求日</th>
                        <th>支払期限</th>
                        <th>状態</th>
                        <th className="align-right">請求金額（税込）</th>
                        <th className="align-right">入金済</th>
                        <th className="align-right">未入金</th>
                        <th className="align-right">操作</th>
                      </tr>
                    </thead>
                    <tbody>
                      {detail.invoices.map((invoice) => (
                        <tr key={invoice.id}>
                          <td className="mono">{invoice.invoiceNo}</td>
                          <td className="nowrap">{formatDate(invoice.invoiceDate)}</td>
                          <td className="nowrap">{formatDate(invoice.dueDate)}</td>
                          <td>
                            <StatusPill status={invoice.status} />
                          </td>
                          <td className="align-right amount">
                            {formatCurrency(invoice.amount, invoice.currency)}
                          </td>
                          <td className="align-right amount">
                            {formatCurrency(invoice.paidAmount, invoice.currency)}
                          </td>
                          <td
                            className="align-right amount"
                            style={invoice.unpaidAmount > 0 ? { color: '#9A2B1F' } : undefined}
                          >
                            {formatCurrency(invoice.unpaidAmount, invoice.currency)}
                          </td>
                          <td className="align-right">
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => editingInvoiceId === invoice.id ? setEditingInvoiceId(null) : handleStartInvoiceEdit(invoice)}
                            >
                              {editingInvoiceId === invoice.id ? '閉じる' : '請求を変更'}
                            </button>{' '}
                            {invoice.status !== '入金済' ? (
                              <button
                                type="button"
                                className="btn btn-primary btn-sm"
                                onClick={() => {
                                  if (payingInvoiceId === invoice.id) {
                                    setPayingInvoiceId(null);
                                  } else {
                                    handleStartPayment(invoice);
                                  }
                                }}
                              >
                                {payingInvoiceId === invoice.id ? '閉じる' : '入金を登録'}
                              </button>
                            ) : (
                              <span className="pill" style={{ background: '#E6F5EE', color: '#14633A', fontSize: 12 }}>
                                ✓ 消込完了
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* 請求変更フォーム */}
                {detail.invoices.map((invoice) => {
                  if (editingInvoiceId !== invoice.id) return null;
                  const amount = Number(invoiceEditAmount);
                  return (
                    <div key={`invoice-edit-${invoice.id}`} className="card-pad order-detail-inline-editor">
                      <h3 className="section-title">請求 {invoice.invoiceNo} を変更</h3>
                      <div className="form-grid three">
                        <div className="field">
                          <label htmlFor="invoiceEditAmount">請求金額（税込） *</label>
                          <input id="invoiceEditAmount" type="number" min={1} step={1} value={invoiceEditAmount} onChange={(event) => setInvoiceEditAmount(event.target.value)} />
                        </div>
                        <div className="field">
                          <label htmlFor="invoiceEditDueDate">支払期限</label>
                          <input id="invoiceEditDueDate" type="date" value={invoiceEditDueDate} onChange={(event) => setInvoiceEditDueDate(event.target.value)} />
                        </div>
                        <div className="field">
                          <label htmlFor="invoiceEditReason">変更理由 *</label>
                          <input id="invoiceEditReason" value={invoiceEditReason} onChange={(event) => setInvoiceEditReason(event.target.value)} placeholder="変更内容と理由を入力" />
                        </div>
                      </div>
                      <div className="btn-row order-detail-inline-editor-actions">
                        <button type="button" className="btn btn-secondary btn-sm" disabled={updateInvoiceMutation.isPending} onClick={() => setEditingInvoiceId(null)}>キャンセル</button>
                        <button type="button" className="btn btn-primary btn-sm" disabled={updateInvoiceMutation.isPending || !Number.isFinite(amount) || amount <= 0 || !invoiceEditReason.trim()} onClick={() => updateInvoiceMutation.mutate({ invoiceId: invoice.id, amount, dueDate: invoiceEditDueDate || null, changeReason: invoiceEditReason.trim() })}>{updateInvoiceMutation.isPending ? '保存中…' : '保存'}</button>
                      </div>
                    </div>
                  );
                })}

                {/* 入金登録フォーム（選択した請求に対して表示） */}
                {detail.invoices.map((invoice) => {
                  if (payingInvoiceId !== invoice.id) return null;
                  return (
                    <div
                      key={`pay-form-${invoice.id}`}
                      className="card-pad"
                      style={{
                        margin: '0 16px',
                        background: '#f8fafc',
                        border: '1px solid var(--border-table)',
                        borderRadius: 10,
                      }}
                    >
                      <div className="inline" style={{ justifyContent: 'space-between', marginBottom: 12 }}>
                        <h3 className="section-title" style={{ margin: 0, fontSize: 16 }}>
                          請求 {invoice.invoiceNo} への入金を登録
                        </h3>
                        <span className="subtle">
                          請求額：{formatCurrency(invoice.amount, invoice.currency)} ／ 未入金残高：
                          <strong style={{ color: '#9A2B1F', marginLeft: 4 }}>
                            {formatCurrency(invoice.unpaidAmount, invoice.currency)}
                          </strong>
                        </span>
                      </div>
                      <div className="form-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))' }}>
                        <div className="field">
                          <label htmlFor="detailPaidAmount">入金額（円） *</label>
                          <input
                            id="detailPaidAmount"
                            type="number"
                            min={1}
                            value={paidAmount}
                            onChange={(e) => setPaidAmount(Number(e.target.value))}
                          />
                        </div>
                        <div className="field">
                          <label htmlFor="detailPaidDate">入金日 *</label>
                          <input
                            id="detailPaidDate"
                            type="date"
                            value={paidDate}
                            onChange={(e) => setPaidDate(e.target.value)}
                          />
                        </div>
                        <div className="field">
                          <label htmlFor="detailPaymentMethod">入金方法</label>
                          <OptionSelect
                            id="detailPaymentMethod"
                            listKey="TransferMethod"
                            value={paymentMethod}
                            onChange={(value) => setPaymentMethod(value ?? '')}
                            emptyLabel="入金方法を選択"
                            required
                          />
                        </div>
                        <div className="field">
                          <label htmlFor="detailPaymentFee">振込手数料（円）</label>
                          <input
                            id="detailPaymentFee"
                            type="number"
                            min={0}
                            value={paymentFee}
                            onChange={(e) => setPaymentFee(Number(e.target.value))}
                          />
                        </div>
                      </div>
                      <div className="inline" style={{ justifyContent: 'flex-end', marginTop: 14 }}>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => setPayingInvoiceId(null)}
                        >
                          キャンセル
                        </button>
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          disabled={paymentMutation.isPending || paidAmount <= 0}
                          onClick={() => {
                            setPaymentError(null);
                            paymentMutation.mutate();
                          }}
                        >
                          {paymentMutation.isPending ? '登録中…' : '入金を登録・消込'}
                        </button>
                      </div>
                    </div>
                  );
                })}

                {/* 各請求の入金履歴 */}
                {detail.invoices.map((invoice) => {
                  if (invoice.payments.length === 0) return null;
                  return (
                    <div key={`payments-${invoice.id}`} style={{ padding: '0 16px', marginTop: 8 }}>
                      <div className="subtle" style={{ fontWeight: 700, marginBottom: 6 }}>
                        入金履歴（請求 {invoice.invoiceNo}）
                      </div>
                      <table className="data-table" style={{ fontSize: 13 }}>
                        <thead>
                          <tr style={{ background: '#f1f5f9' }}>
                            <th style={{ padding: '6px 12px' }}>入金日</th>
                            <th style={{ padding: '6px 12px' }} className="align-right">
                              入金額
                            </th>
                            <th style={{ padding: '6px 12px' }}>方法</th>
                            <th style={{ padding: '6px 12px' }} className="align-right">
                              手数料
                            </th>
                            <th style={{ padding: '6px 12px' }}>操作</th>
                          </tr>
                        </thead>
                        <tbody>
                          {invoice.payments.map((p) => (
                            <tr key={p.id}>
                              <td style={{ padding: '6px 12px' }} className="nowrap">
                                {formatDate(p.paidDate)}
                              </td>
                              <td style={{ padding: '6px 12px' }} className="align-right amount">
                                {formatCurrency(p.paidAmount, p.currency)}
                              </td>
                              <td style={{ padding: '6px 12px' }}>{p.method ?? '—'}</td>
                              <td style={{ padding: '6px 12px' }} className="align-right">
                                {p.fee ? formatCurrency(p.fee, p.currency) : '—'}
                              </td>
                              <td style={{ padding: '6px 12px' }} className="nowrap">
                                <button
                                  type="button"
                                  className="btn btn-secondary btn-sm"
                                  onClick={() => editingPayment?.paymentId === p.id ? setEditingPayment(null) : handleStartPaymentEdit(invoice.id, p)}
                                >
                                  {editingPayment?.paymentId === p.id ? '閉じる' : '変更'}
                                </button>{' '}
                                <button
                                  type="button"
                                  className="btn btn-danger btn-sm"
                                  onClick={() => {
                                    const reason = window.prompt('取消理由を入力してください');
                                    if (reason?.trim()) paymentCancelMutation.mutate({ invoiceId: invoice.id, paymentId: p.id, reason: reason.trim() });
                                  }}
                                >
                                  取消
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                      {editingPayment?.invoiceId === invoice.id ? (
                        <div className="card-pad order-detail-inline-editor payment-change-editor">
                          <h3 className="section-title">入金情報を変更</h3>
                          <div className="form-grid three">
                            <div className="field">
                              <label htmlFor="paymentEditAmount">入金額 *</label>
                              <input id="paymentEditAmount" type="number" min={1} step={1} value={editingPayment.paidAmount} onChange={(event) => setEditingPayment({ ...editingPayment, paidAmount: event.target.value })} />
                            </div>
                            <div className="field">
                              <label htmlFor="paymentEditDate">入金日 *</label>
                              <input id="paymentEditDate" type="date" value={editingPayment.paidDate} onChange={(event) => setEditingPayment({ ...editingPayment, paidDate: event.target.value })} />
                            </div>
                            <div className="field">
                              <label htmlFor="paymentEditMethod">入金方法 *</label>
                              <OptionSelect id="paymentEditMethod" listKey="TransferMethod" value={editingPayment.method} onChange={(value) => setEditingPayment({ ...editingPayment, method: value ?? '' })} emptyLabel="入金方法を選択" required />
                            </div>
                            <div className="field">
                              <label htmlFor="paymentEditFee">振込手数料</label>
                              <input id="paymentEditFee" type="number" min={0} step={1} value={editingPayment.fee} onChange={(event) => setEditingPayment({ ...editingPayment, fee: event.target.value })} />
                            </div>
                            <div className="field span-2">
                              <label htmlFor="paymentEditReason">変更理由 *</label>
                              <input id="paymentEditReason" value={editingPayment.reason} onChange={(event) => setEditingPayment({ ...editingPayment, reason: event.target.value })} placeholder="変更内容と理由を入力" />
                            </div>
                          </div>
                          <div className="btn-row order-detail-inline-editor-actions">
                            <button type="button" className="btn btn-secondary btn-sm" disabled={paymentCorrectionMutation.isPending} onClick={() => setEditingPayment(null)}>キャンセル</button>
                            <button
                              type="button"
                              className="btn btn-primary btn-sm"
                              disabled={paymentCorrectionMutation.isPending || Number(editingPayment.paidAmount) <= 0 || !editingPayment.paidDate || !editingPayment.method || !editingPayment.reason.trim()}
                              onClick={() => paymentCorrectionMutation.mutate({
                                invoiceId: editingPayment.invoiceId,
                                paymentId: editingPayment.paymentId,
                                paidAmount: Number(editingPayment.paidAmount),
                                paidDate: editingPayment.paidDate,
                                method: editingPayment.method,
                                fee: editingPayment.fee === '' ? undefined : Number(editingPayment.fee),
                                reason: editingPayment.reason.trim(),
                              })}
                            >
                              {paymentCorrectionMutation.isPending ? '保存中…' : '保存'}
                            </button>
                          </div>
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            ) : null}
          </section>

          <OrderPurchaseOrdersPanel order={order} purchaseOrders={detail.purchaseOrders} />

          <section className="card">
            <div className="card-header">
              <div>
                <h2 className="card-title">輸入申請・国際輸送</h2>
                <p className="card-subtitle">書類準備から通関許可までの記録</p>
              </div>
              <Link className="btn btn-secondary btn-sm" to={`/imports?orderId=${order.id}`}>
                輸入申請を確認
              </Link>
            </div>
            {detail.importApplications.length === 0 ? (
              <div className="empty-state">輸入申請はまだありません</div>
            ) : (
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>申請番号</th>
                      <th>発注番号</th>
                      <th>申請種別</th>
                      <th>申請日</th>
                      <th>確認完了日</th>
                      <th>輸入許可日</th>
                      <th>状態</th>
                      <th className="align-right">書類</th>
                    </tr>
                  </thead>
                  <tbody>
                    {detail.importApplications.map((application) => (
                      <tr key={application.id}>
                        <td className="mono">{application.applicationNo}</td>
                        <td className="mono">{application.purchaseOrderNo ?? '—'}</td>
                        <td>{application.applicationType}</td>
                        <td className="nowrap">{formatDate(application.appliedDate)}</td>
                        <td className="nowrap">{formatDate(application.confirmedDate)}</td>
                        <td className="nowrap">{formatDate(application.importPermitDate)}</td>
                        <td><StatusPill status={application.status} /></td>
                        <td className="align-right">{formatNumber(application.documents.length)}件</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <OrderShipmentsPanel
            order={order}
            purchaseOrders={detail.purchaseOrders}
            shipments={detail.shipments}
          />

          <section className="card card-pad">
            <h2 className="section-title">経過メモ</h2>
            {noteError ? <ErrorAlert error={noteError} /> : null}
            <div className="form-grid" style={{ marginBottom: 16 }}>
              <div className="field">
                <label htmlFor="statusNoteDate">日付</label>
                <input id="statusNoteDate" type="date" value={noteDate} onChange={(e) => setNoteDate(e.target.value)} />
              </div>
              <div className="field span-2">
                <label htmlFor="statusNoteContent">内容</label>
                <div className="inline" style={{ gap: 8 }}>
                  <input id="statusNoteContent" type="text" value={noteContent} onChange={(e) => setNoteContent(e.target.value)} placeholder="確認・連絡の経過を入力" style={{ flex: 1 }} />
                  <button type="button" className="btn btn-primary btn-sm" disabled={addNoteMutation.isPending || !noteContent.trim()} onClick={() => addNoteMutation.mutate()}>
                    {addNoteMutation.isPending ? '追加中…' : 'メモを追加'}
                  </button>
                </div>
              </div>
            </div>
            {(detail.notes ?? []).length === 0 ? (
              <div className="subtle">経過メモはまだありません</div>
            ) : (
              <div className="table-wrap">
                <table className="data-table">
                  <thead><tr><th>日付</th><th>内容</th><th /></tr></thead>
                  <tbody>
                    {detail.notes.map((n) => (
                      <tr key={n.id}>
                        <td className="nowrap">{formatDate(n.notedOn)}</td>
                        <td>{n.content}</td>
                        <td className="align-right">
                          <button type="button" className="btn btn-danger btn-sm" disabled={deleteNoteMutation.isPending} onClick={() => deleteNoteMutation.mutate(n.id)}>削除</button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <OrderHistoryPanel orderId={order.id} />
        </>
      ) : null}

      {showCancelConfirm && order ? (
        <div
          className="app-modal-backdrop confirm-dialog-backdrop"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeCancelConfirm();
          }}
        >
          <section
            className="app-modal confirm-dialog"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="cancel-order-title"
            aria-describedby="cancel-order-description"
          >
            <div className="confirm-dialog-icon" aria-hidden="true">!</div>
            <h2 id="cancel-order-title">受付を取り消しますか？</h2>
            <p id="cancel-order-description">
              受注 <strong>{order.orderNo}</strong> を取消します。この操作は元に戻せません。
            </p>
            {cancelMutation.isError ? <ErrorAlert error={cancelMutation.error} /> : null}
            <div className="app-modal-actions confirm-dialog-actions">
              <button type="button" className="btn btn-secondary" disabled={cancelMutation.isPending} onClick={closeCancelConfirm}>
                キャンセル
              </button>
              <button
                type="button"
                className="btn btn-danger"
                disabled={cancelMutation.isPending}
                onClick={() => {
                  setMessage(null);
                  cancelMutation.mutate();
                }}
              >
                {cancelMutation.isPending ? '取消中…' : '受付を取り消す'}
              </button>
            </div>
          </section>
        </div>
      ) : null}
    </main>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div className="info-item">
      <span className="info-label">{label}</span>
      <span className="info-value">{value}</span>
    </div>
  );
}
