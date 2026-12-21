import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { PageHeader } from '../components/elements/PageHeader';
import { CustomerPicker } from '../components/CustomerPicker';
import { OptionSelect } from '../components/elements/OptionSelect';
import { ErrorAlert, LoadingState, SuccessAlert } from '../components/elements/StateViews';
import { StatusPill } from '../components/elements/StatusPill';
import {
  cancelPurchaseOrder,
  createPurchaseOrdersFromSo,
  deletePurchaseOrder,
  getPurchaseOrder,
  getPurchaseOrders,
  updatePurchaseOrder,
} from '../features/purchaseOrders/api/purchaseOrdersApi';
import { getMasterRows } from '../features/masterTable/api/masterTableApi';
import { PurchaseOrdersTable } from '../features/purchaseOrders/components/PurchaseOrdersTable';
import { PREPAYMENT_OVERRIDE_REASON, PrepaymentPurchaseConfirmDialog } from '../features/purchaseOrders/components/PrepaymentPurchaseConfirmDialog';
import { getSalesOrderDetail, getSalesOrders } from '../features/salesOrders/api/salesOrdersApi';
import { formatCurrency, formatDate, formatNumber } from '../lib/format';
import type { PurchaseOrderSummary } from '../types/api';

interface PurchaseOrderEditForm {
  supplierId: string;
  orderedDate: string;
  scheduledShipDate: string;
  confirmedShipDate: string;
  currency: string;
  note: string;
  boxStatus: string | null;
  packingListStatus: string | null;
  payoneerSubmittedDate: string;
  lines: Array<{ id: string; productName: string; productCode: string; quantity: string; unitCost: string }>;
}

export function PurchaseOrdersPage() {
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();
  const initialOrderId = searchParams.get('orderId') ?? '';
  const [selectedOrderId, setSelectedOrderId] = useState(initialOrderId);
  const [selectedLineIds, setSelectedLineIds] = useState<string[]>([]);
  const [scheduledShipDate, setScheduledShipDate] = useState('');
  const [showUnorderedOnly, setShowUnorderedOnly] = useState(true);
  const [showPaidOnly, setShowPaidOnly] = useState(false);
  const [sourceCustomerId, setSourceCustomerId] = useState('');
  const [listKeyword, setListKeyword] = useState('');
  const [listStatus, setListStatus] = useState('');
  const [listCustomerId, setListCustomerId] = useState('');
  const [listOrderDateFrom, setListOrderDateFrom] = useState('');
  const [listOrderDateTo, setListOrderDateTo] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [showPrepaymentWarning, setShowPrepaymentWarning] = useState(false);

  // 発注編集ステート
  const [editingPo, setEditingPo] = useState<PurchaseOrderSummary | null>(null);
  const [editForm, setEditForm] = useState<PurchaseOrderEditForm | null>(null);
  const [deletingPo, setDeletingPo] = useState<PurchaseOrderSummary | null>(null);

  const poQuery = useQuery({
    queryKey: ['purchase-orders', listCustomerId, listOrderDateFrom, listOrderDateTo],
    queryFn: () => getPurchaseOrders({
      customerId: listCustomerId || undefined,
      orderDateFrom: listOrderDateFrom || undefined,
      orderDateTo: listOrderDateTo || undefined,
    }),
  });
  const editingPoQuery = useQuery({
    queryKey: ['purchase-order', editingPo?.id],
    queryFn: () => getPurchaseOrder(editingPo!.id),
    enabled: Boolean(editingPo),
  });
  const suppliersQuery = useQuery({
    queryKey: ['master-rows', 'suppliers', 'purchase-order-edit'],
    queryFn: () => getMasterRows('suppliers', { limit: 200, offset: 0, isActive: true }),
  });
  const ordersQuery = useQuery({
    queryKey: ['sales-orders', 'purchase-source'],
    queryFn: () => getSalesOrders({ limit: 200 }),
  });
  const orderDetailQuery = useQuery({
    queryKey: ['sales-order-detail', selectedOrderId],
    queryFn: () => getSalesOrderDetail(selectedOrderId),
    enabled: Boolean(selectedOrderId),
  });

  useEffect(() => {
    if (!orderDetailQuery.data) return;
    setSelectedLineIds(
      orderDetailQuery.data.order.lines
        .filter((line) => line.lineStatus === '受付')
        .map((line) => line.id),
    );
  }, [orderDetailQuery.data]);

  const createMutation = useMutation({
    mutationFn: createPurchaseOrdersFromSo,
    onSuccess: (result) => {
      setShowPrepaymentWarning(false);
      setMessage(`追加しました：${result.items.map((po) => po.poNo).join(', ')}`);
      setError(null);
      setSelectedLineIds([]);
      void queryClient.invalidateQueries({ queryKey: ['purchase-orders'] });
      void queryClient.invalidateQueries({ queryKey: ['sales-orders'] });
      void queryClient.invalidateQueries({ queryKey: ['sales-order-detail'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard-kpis'] });
    },
    onError: (caught) => setError(caught),
  });

  useEffect(() => {
    const po = editingPoQuery.data;
    if (!po || !editingPo || po.id !== editingPo.id) return;
    setEditForm({
      supplierId: po.supplierId,
      orderedDate: po.orderedDate,
      scheduledShipDate: po.scheduledShipDate ?? po.promisedDate ?? '',
      confirmedShipDate: po.confirmedShipDate ?? '',
      currency: po.currency,
      note: po.note ?? '',
      boxStatus: po.boxStatus,
      packingListStatus: po.packingListStatus,
      payoneerSubmittedDate: po.payoneerSubmittedDate ?? '',
      lines: po.lines.map((line) => ({
        id: line.id,
        productName: line.productName ?? '—',
        productCode: line.productCode ?? '',
        quantity: String(line.quantity),
        unitCost: String(line.unitCost ?? 0),
      })),
    });
  }, [editingPo, editingPoQuery.data]);

  const managementMutation = useMutation({
    mutationFn: () => {
      if (!editingPo || !editForm) throw new Error('発注が選択されていません');
      const lines = editForm.lines.map((line) => ({
        id: line.id,
        quantity: Number(line.quantity),
        unitCost: Number(line.unitCost),
      }));
      if (lines.some((line) => !Number.isInteger(line.quantity) || line.quantity <= 0)) {
        throw new Error('数量は1以上の整数で入力してください');
      }
      if (lines.some((line) => !Number.isFinite(line.unitCost) || line.unitCost < 0)) {
        throw new Error('仕入単価は0以上で入力してください');
      }
      return updatePurchaseOrder(editingPo.id, {
        supplierId: editForm.supplierId,
        orderedDate: editForm.orderedDate,
        scheduledShipDate: editForm.scheduledShipDate || null,
        confirmedShipDate: editForm.confirmedShipDate || null,
        currency: editForm.currency.toUpperCase(),
        note: editForm.note || null,
        boxStatus: editForm.boxStatus,
        packingListStatus: editForm.packingListStatus,
        payoneerSubmittedDate: editForm.payoneerSubmittedDate || null,
        lines,
      });
    },
    onSuccess: (updated) => {
      setMessage(`発注 ${updated.poNo} を更新しました`);
      setError(null);
      setEditingPo(null);
      setEditForm(null);
      void queryClient.invalidateQueries({ queryKey: ['purchase-orders'] });
      void queryClient.invalidateQueries({ queryKey: ['purchase-order'] });
      void queryClient.invalidateQueries({ queryKey: ['sales-order-detail'] });
    },
    onError: (caught) => setError(caught),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deletePurchaseOrder(id),
    onSuccess: () => {
      const poNo = deletingPo?.poNo;
      setMessage(poNo ? `発注 ${poNo} を削除しました` : '発注を削除しました');
      setError(null);
      setDeletingPo(null);
      setSelectedOrderId('');
      setSelectedLineIds([]);
      void queryClient.invalidateQueries({ queryKey: ['purchase-orders'] });
      void queryClient.invalidateQueries({ queryKey: ['sales-orders'] });
      void queryClient.invalidateQueries({ queryKey: ['sales-order-detail'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard-kpis'] });
    },
    onError: (caught) => setError(caught),
  });

  const startEditManagement = (po: PurchaseOrderSummary) => {
    setEditingPo(po);
    setEditForm(null);
    setMessage(null);
    setError(null);
  };

  const selectedOrderLines = useMemo(
    () => (orderDetailQuery.data?.order.lines ?? []).filter((line) => line.lineStatus === '受付'),
    [orderDetailQuery.data],
  );
  const sourceOrders = useMemo(
    () => (ordersQuery.data?.items ?? []).filter((order) => {
      if (sourceCustomerId && order.customerId !== sourceCustomerId) return false;
      if (showUnorderedOnly && order.status !== '受付') return false;
      if (showPaidOnly && order.paymentStatus !== '入金済み') return false;
      return true;
    }),
    [ordersQuery.data, showPaidOnly, showUnorderedOnly, sourceCustomerId],
  );
  useEffect(() => {
    if (!ordersQuery.data || !selectedOrderId) return;
    if (!sourceOrders.some((order) => order.id === selectedOrderId)) {
      setSelectedOrderId('');
      setSelectedLineIds([]);
    }
  }, [ordersQuery.data, selectedOrderId, sourceOrders]);
  const purchaseOrderStatuses = useMemo(
    () => [...new Set((poQuery.data?.items ?? []).map((item) => item.status))].sort(),
    [poQuery.data],
  );
  const filteredPurchaseOrders = useMemo(() => {
    const keyword = listKeyword.trim().toLocaleLowerCase('ja');
    return (poQuery.data?.items ?? []).filter((item) => {
      if (listStatus && item.status !== listStatus) return false;
      if (!keyword) return true;
      return `${item.poNo} ${item.salesOrderNo ?? ''} ${item.supplierName} ${item.status}`
        .toLocaleLowerCase('ja')
        .includes(keyword);
    });
  }, [listKeyword, listStatus, poQuery.data]);

  const toggleLine = (lineId: string) => {
    setSelectedLineIds((current) =>
      current.includes(lineId) ? current.filter((id) => id !== lineId) : [...current, lineId],
    );
  };

  const selectSourceOrder = (orderId: string) => {
    setSelectedOrderId(orderId);
    setSelectedLineIds([]);
    setMessage(null);
    setError(null);
  };

  const submit = () => {
    setError(null);
    setMessage(null);
    if (selectedLineIds.length === 0) {
      setError(new Error('発注する受注明細を1件以上選択してください'));
      return;
    }
    if (orderDetailQuery.data?.order.paymentStatus !== '入金済み') {
      setShowPrepaymentWarning(true);
      return;
    }
    createMutation.mutate({
      salesOrderLineIds: selectedLineIds,
      scheduledShipDate: scheduledShipDate || undefined,
    });
  };

  const confirmPrepaymentPurchase = () => {
    createMutation.mutate({
      salesOrderLineIds: selectedLineIds,
      scheduledShipDate: scheduledShipDate || undefined,
      prepaymentOverride: { reason: PREPAYMENT_OVERRIDE_REASON },
    });
  };

  return (
    <main className="page purchase-orders-page">
      <PageHeader
        eyebrow="PURCHASE ORDERS"
        title="発注管理"
        description="受付の受注明細から、仕入先ごとの発注を作成・確定します。"
        showDate={false}
      />

      {message ? <SuccessAlert message={message} onDismiss={() => setMessage(null)} /> : null}
      {error ? <ErrorAlert error={error} /> : null}
      {createMutation.isError ? <ErrorAlert error={createMutation.error} /> : null}

      <section className="card card-pad">
          <div className="purchase-order-create-layout">
            <div className="form-grid purchase-order-create-controls">
              <div className="field">
                <label htmlFor="sourceOrder">受注明細から発注を作成</label>
                <select
                  id="sourceOrder"
                  value={selectedOrderId}
                  onChange={(event) => selectSourceOrder(event.target.value)}
                >
                  <option value="">選択してください</option>
                  {sourceOrders.map((order) => (
                    <option key={order.id} value={order.id} disabled={order.status !== '受付'}>
                      {order.orderNo}：{order.customerName}（{order.mainProductName}）
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="scheduledShipDate">納期予定日（発送予定日）</label>
                <input
                  id="scheduledShipDate"
                  type="date"
                  value={scheduledShipDate}
                  onChange={(event) => setScheduledShipDate(event.target.value)}
                />
              </div>
            </div>
            <div className="purchase-source-orders" aria-label="発注する受注一覧">
              <div className="purchase-source-orders-heading">
                <div>
                  <h3>発注する受注を選択</h3>
                  <p>受付中の受注から選択してください</p>
                </div>
              </div>
              <div className="purchase-source-orders-toolbar">
                <div className="purchase-source-orders-filters" aria-label="受注の検索条件">
                  <div className="purchase-source-customer-filter standard-customer-filter">
                    <span>顧客</span>
                    <CustomerPicker
                      value={sourceCustomerId}
                      onChange={setSourceCustomerId}
                      emptyLabel="すべての顧客"
                      compact
                      allowClear
                    />
                  </div>
                  <label>
                    <input
                      type="checkbox"
                      checked={showUnorderedOnly}
                      onChange={(event) => setShowUnorderedOnly(event.target.checked)}
                    />
                    未発注
                  </label>
                  <label>
                    <input
                      type="checkbox"
                      checked={showPaidOnly}
                      onChange={(event) => setShowPaidOnly(event.target.checked)}
                    />
                    入金済み
                  </label>
                  <span>{formatNumber(sourceOrders.length)}件</span>
                </div>
              </div>
              {ordersQuery.isLoading ? <LoadingState /> : null}
              {ordersQuery.isError ? <ErrorAlert error={ordersQuery.error} /> : null}
              {ordersQuery.data && sourceOrders.length > 0 ? (
                <div className="purchase-source-orders-table-wrap">
                  <table className="purchase-source-orders-table">
                    <thead>
                      <tr>
                        <th>受注日</th>
                        <th>受注番号</th>
                        <th>主な製品</th>
                        <th className="align-right">数量</th>
                        <th className="align-right">金額（税抜）</th>
                        <th>納期予定日</th>
                        <th>納期確定日</th>
                        <th aria-label="操作" />
                      </tr>
                    </thead>
                    <tbody>
                      {sourceOrders.map((order) => {
                        const isSelected = order.id === selectedOrderId;
                        const isSelectable = order.status === '受付';
                        return (
                          <tr key={order.id} className={isSelected ? 'selected' : undefined}>
                            <td className="nowrap">{formatDate(order.orderDate)}</td>
                            <td className="mono nowrap">{order.orderNo}</td>
                            <td className="purchase-source-product" title={order.mainProductName}>
                              {order.mainProductName}
                            </td>
                            <td className="align-right nowrap">{formatNumber(order.quantity)}</td>
                            <td className="align-right amount nowrap">
                              {formatCurrency(order.totalAmount, order.currency)}
                            </td>
                            <td className="nowrap">{formatDate(order.scheduledShipDate ?? null)}</td>
                            <td className="nowrap">{formatDate(order.confirmedShipDate ?? null)}</td>
                            <td className="purchase-source-select-cell">
                              <button
                                type="button"
                                className={isSelected ? 'btn btn-primary' : 'btn btn-secondary'}
                                onClick={() => selectSourceOrder(order.id)}
                                aria-pressed={isSelected}
                                disabled={!isSelectable}
                              >
                                {isSelected ? '選択中' : isSelectable ? '選択' : order.status}
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ) : null}
              {ordersQuery.data && sourceOrders.length === 0 ? (
                <div className="purchase-source-orders-empty">検索条件に一致する受注はありません。</div>
              ) : null}
            </div>
          </div>

          {orderDetailQuery.data && selectedOrderLines.length > 0 ? (
            <>
              <div className="table-wrap" style={{ marginTop: 20 }}>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>選択</th>
                      <th>製品</th>
                      <th className="align-right">数量</th>
                      <th className="align-right">仕入単価</th>
                      <th className="align-right">金額</th>
                    </tr>
                  </thead>
                  <tbody>
                    {selectedOrderLines.map((line) => (
                      <tr key={line.id}>
                        <td>
                          <input
                            type="checkbox"
                            checked={selectedLineIds.includes(line.id)}
                            onChange={() => toggleLine(line.id)}
                            aria-label={`${line.productName} を選択`}
                          />
                        </td>
                        <td>
                          <div style={{ fontWeight: 700 }}>{line.productName}</div>
                          <div className="subtle">{line.productCode}</div>
                        </td>
                        <td className="align-right nowrap">{formatNumber(line.quantity)}</td>
                        <td className="align-right amount">
                          {line.supplierUnitCost == null
                            ? '未設定'
                            : formatCurrency(line.supplierUnitCost, line.supplierCurrency ?? 'JPY')}
                        </td>
                        <td className="align-right amount">
                          {line.supplierUnitCost == null
                            ? '—'
                            : formatCurrency(
                                line.supplierUnitCost * line.quantity,
                                line.supplierCurrency ?? 'JPY',
                              )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="inline" style={{ justifyContent: 'flex-end', marginTop: 16 }}>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={createMutation.isPending}
                  onClick={submit}
                >
                  {createMutation.isPending ? '作成中…' : '発注を作成・確定'}
                </button>
              </div>
            </>
          ) : null}
          {orderDetailQuery.data && selectedOrderLines.length === 0 ? (
            <div className="alert alert-info" style={{ marginTop: 16 }}>
              この受注には「受付」の明細がありません。
            </div>
          ) : null}
      </section>

      <section className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">発注一覧</h2>
          </div>
        </div>
        <div className="list-filter-bar" aria-label="発注一覧の検索条件">
          <div className="list-filter-field purchase-filter-customer standard-customer-filter">
            <span>顧客</span>
            <CustomerPicker value={listCustomerId} onChange={setListCustomerId} emptyLabel="すべての顧客" compact allowClear />
          </div>
          <label className="list-filter-field">
            <span>検索</span>
            <input
              type="search"
              value={listKeyword}
              placeholder="発注番号・受注番号・仕入先を検索"
              onChange={(event) => setListKeyword(event.target.value)}
            />
          </label>
          <label className="list-filter-field">
            <span>状態</span>
            <select value={listStatus} onChange={(event) => setListStatus(event.target.value)}>
              <option value="">すべて</option>
              {purchaseOrderStatuses.map((status) => <option key={status} value={status}>{status}</option>)}
            </select>
          </label>
          <div className="list-filter-field list-filter-date-range">
            <span>受注日</span>
            <div>
              <input aria-label="受注日の開始日" type="date" value={listOrderDateFrom} onChange={(event) => setListOrderDateFrom(event.target.value)} />
              <span>〜</span>
              <input aria-label="受注日の終了日" type="date" value={listOrderDateTo} onChange={(event) => setListOrderDateTo(event.target.value)} />
            </div>
          </div>
          <button
            type="button"
            className="list-filter-reset"
            disabled={!listKeyword && !listStatus && !listCustomerId && !listOrderDateFrom && !listOrderDateTo}
            onClick={() => { setListKeyword(''); setListStatus(''); setListCustomerId(''); setListOrderDateFrom(''); setListOrderDateTo(''); }}
          >
            ↻ リセット
          </button>
        </div>
        {poQuery.isLoading ? <LoadingState /> : null}
        {poQuery.isError ? (
          <div className="card-pad">
            <ErrorAlert error={poQuery.error} />
          </div>
        ) : null}
        {poQuery.data ? (
          <PurchaseOrdersTable
            items={filteredPurchaseOrders}
            showAmount
            onEdit={startEditManagement}
            onDelete={(po) => {
              setDeletingPo(po);
              setMessage(null);
              setError(null);
            }}
          />
        ) : null}
      </section>

      {showPrepaymentWarning ? (
        <PrepaymentPurchaseConfirmDialog
          pending={createMutation.isPending}
          onCancel={() => setShowPrepaymentWarning(false)}
          onConfirm={confirmPrepaymentPurchase}
        />
      ) : null}

      {deletingPo ? (
        <div
          className="app-modal-backdrop confirm-dialog-backdrop"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !deleteMutation.isPending) setDeletingPo(null);
          }}
        >
          <section className="app-modal confirm-dialog" role="alertdialog" aria-modal="true" aria-labelledby="delete-po-title">
            <div className="confirm-dialog-icon" aria-hidden="true">!</div>
            <h2 id="delete-po-title">発注を削除しますか？</h2>
            <p>
              発注 <strong>{deletingPo.poNo}</strong> を削除し、対象の受注明細を「受付」に戻します。
              輸入・配送・入荷処理が進んでいる場合は削除できません。
            </p>
            <div className="app-modal-actions confirm-dialog-actions">
              <button type="button" className="btn btn-secondary" disabled={deleteMutation.isPending} onClick={() => setDeletingPo(null)}>
                キャンセル
              </button>
              <button type="button" className="btn btn-danger" disabled={deleteMutation.isPending} onClick={() => deleteMutation.mutate(deletingPo.id)}>
                {deleteMutation.isPending ? '削除中…' : '削除する'}
              </button>
            </div>
          </section>
        </div>
      ) : null}

      {editingPo ? (
        <div className="app-modal-backdrop" role="presentation" onMouseDown={(event)=>{if(event.target===event.currentTarget&&!managementMutation.isPending){setEditingPo(null);setEditForm(null)}}}>
        <section className="app-modal app-modal-wide" role="dialog" aria-modal="true" aria-labelledby="packing-title">
          <div className="app-modal-header">
            <h2 className="section-title" style={{ marginBottom: 0 }}>
              <span id="packing-title">発注 {editingPo.poNo} を編集</span>
            </h2>
            <button
              type="button"
              className="app-modal-close"
              onClick={() => { setEditingPo(null); setEditForm(null); }}
              aria-label="閉じる"
            >
              ×
            </button>
          </div>
          {editingPoQuery.isLoading || !editForm ? <LoadingState /> : null}
          {editingPoQuery.isError ? <ErrorAlert error={editingPoQuery.error} /> : null}
          {managementMutation.isError ? <ErrorAlert error={managementMutation.error} /> : null}
          {editForm ? <>
            <div className="info-grid" style={{ marginBottom: 16 }}>
              <div className="info-item"><span className="info-label">発注番号（変更不可）</span><span className="info-value mono">{editingPo.poNo}</span></div>
              <div className="info-item"><span className="info-label">受注番号（変更不可）</span><span className="info-value mono">{editingPo.salesOrderNo ?? '—'}</span></div>
            </div>
            <div className="form-grid">
              <div className="field"><label htmlFor="poEditSupplier">仕入先</label><select id="poEditSupplier" value={editForm.supplierId} onChange={(e)=>setEditForm({...editForm,supplierId:e.target.value})} required>
                <option value="">選択してください</option>
                {(suppliersQuery.data?.items ?? []).map((row)=><option key={row.id} value={row.id}>{String(row.values.supplier_name ?? row.displayValues.supplier_name ?? row.id)}</option>)}
              </select></div>
              <div className="field"><label htmlFor="poEditOrderedDate">発注日</label><input id="poEditOrderedDate" type="date" value={editForm.orderedDate} onChange={(e)=>setEditForm({...editForm,orderedDate:e.target.value})} required /></div>
              <div className="field"><label htmlFor="poEditScheduledShipDate">納期予定日（発送予定日）</label><input id="poEditScheduledShipDate" type="date" value={editForm.scheduledShipDate} onChange={(e)=>setEditForm({...editForm,scheduledShipDate:e.target.value})} /></div>
              <div className="field"><label htmlFor="poEditConfirmedShipDate">納期確定日（発送確定日）</label><input id="poEditConfirmedShipDate" type="date" value={editForm.confirmedShipDate} onChange={(e)=>setEditForm({...editForm,confirmedShipDate:e.target.value})} /></div>
              <div className="field"><label>状態（自動）</label><span className="info-value"><StatusPill status={editingPo.status} /></span></div>
              <div className="field"><label htmlFor="poEditCurrency">通貨</label><input id="poEditCurrency" value={editForm.currency} maxLength={3} onChange={(e)=>setEditForm({...editForm,currency:e.target.value.toUpperCase()})} required /></div>
              <div className="field"><label>箱</label><OptionSelect listKey="presence" value={editForm.boxStatus} onChange={(value)=>setEditForm({...editForm,boxStatus:value})} /></div>
              <div className="field"><label>PL</label><OptionSelect listKey="presence" value={editForm.packingListStatus} onChange={(value)=>setEditForm({...editForm,packingListStatus:value})} /></div>
              <div className="field"><label htmlFor="poEditPayoneer">Payoneer提出日</label><input id="poEditPayoneer" type="date" value={editForm.payoneerSubmittedDate} onChange={(e)=>setEditForm({...editForm,payoneerSubmittedDate:e.target.value})} /></div>
              <div className="field span-2"><label htmlFor="poEditNote">備考</label><input id="poEditNote" value={editForm.note} onChange={(e)=>setEditForm({...editForm,note:e.target.value})} /></div>
            </div>
            <div className="table-wrap" style={{ marginTop: 18 }}><table className="data-table purchase-order-edit-lines"><thead><tr><th>製品</th><th>数量</th><th>仕入単価</th><th className="align-right">金額</th></tr></thead><tbody>
              {editForm.lines.map((line,index)=><tr key={line.id}><td><strong>{line.productName}</strong><div className="subtle">{line.productCode}</div></td><td><input type="number" min="1" step="1" value={line.quantity} onChange={(e)=>setEditForm({...editForm,lines:editForm.lines.map((item,i)=>i===index?{...item,quantity:e.target.value}:item)})} /></td><td><input type="number" min="0" step="0.01" value={line.unitCost} onChange={(e)=>setEditForm({...editForm,lines:editForm.lines.map((item,i)=>i===index?{...item,unitCost:e.target.value}:item)})} /></td><td className="align-right amount">{formatCurrency((Number(line.quantity)||0)*(Number(line.unitCost)||0),editForm.currency)}</td></tr>)}
            </tbody><tfoot><tr><th colSpan={3} className="align-right">合計</th><th className="align-right amount">{formatCurrency(editForm.lines.reduce((sum,line)=>sum+(Number(line.quantity)||0)*(Number(line.unitCost)||0),0),editForm.currency)}</th></tr></tfoot></table></div>
          </> : null}
          <div className="app-modal-actions">
            {editingPo && editingPo.status !== '取消' ? (
              <button
                type="button"
                className="btn btn-danger"
                disabled={managementMutation.isPending}
                onClick={() => {
                  const reason = window.prompt('取消理由を入力してください');
                  if (reason?.trim()) {
                    void cancelPurchaseOrder(editingPo.id, reason.trim()).then(() => {
                      setMessage(`発注 ${editingPo.poNo} を取消しました`);
                      setEditingPo(null);
                      setEditForm(null);
                      void queryClient.invalidateQueries({ queryKey: ['purchase-orders'] });
                      void queryClient.invalidateQueries({ queryKey: ['purchase-order'] });
                    }).catch((caught)=>setError(caught));
                  }
                }}
              >
                発注を取消
              </button>
            ) : null}
            <button type="button" className="btn btn-secondary" onClick={()=>{setEditingPo(null);setEditForm(null)}}>キャンセル</button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={managementMutation.isPending || !editForm}
              onClick={() => managementMutation.mutate()}
            >
              {managementMutation.isPending ? '保存中…' : '変更を保存'}
            </button>
          </div>
        </section></div>
      ) : null}
    </main>
  );
}
