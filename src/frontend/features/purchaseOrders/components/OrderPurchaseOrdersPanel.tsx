import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { ErrorAlert } from '../../../components/elements/StateViews';
import { StatusPill } from '../../../components/elements/StatusPill';
import { formatCurrency, formatDate, formatNumber, todayInputValue } from '../../../lib/format';
import type { PurchaseOrder, SalesOrder } from '../../../types/api';
import {
  cancelPurchaseOrder,
  createPurchaseOrdersFromSo,
  deletePurchaseOrder,
  updatePurchaseOrder,
} from '../api/purchaseOrdersApi';
import { PREPAYMENT_OVERRIDE_REASON, PrepaymentPurchaseConfirmDialog } from './PrepaymentPurchaseConfirmDialog';

export function OrderPurchaseOrdersPanel({
  order,
  purchaseOrders,
}: {
  order: SalesOrder;
  purchaseOrders: PurchaseOrder[];
}) {
  const queryClient = useQueryClient();
  const eligible = order.lines.filter((line) => line.lineStatus === '受付' && line.orderLineType !== 'shipping' && line.orderLineType !== 'discount');
  const [showCreate, setShowCreate] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [scheduledShipDate, setScheduledShipDate] = useState('');
  const [note, setNote] = useState('');
  const [editing, setEditing] = useState<PurchaseOrder | null>(null);
  const [additionalLineIds, setAdditionalLineIds] = useState<Set<string>>(new Set());
  const [showPrepaymentWarning, setShowPrepaymentWarning] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const invalidate = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['sales-order-detail', order.id] }),
      queryClient.invalidateQueries({ queryKey: ['sales-orders'] }),
      queryClient.invalidateQueries({ queryKey: ['purchase-orders'] }),
    ]);
  };

  const createMutation = useMutation({
    mutationFn: (allowPrepayment: boolean) => createPurchaseOrdersFromSo({
      salesOrderLineIds: [...selected],
      scheduledShipDate: scheduledShipDate || undefined,
      note: note || undefined,
      prepaymentOverride: allowPrepayment ? { reason: PREPAYMENT_OVERRIDE_REASON } : undefined,
    }),
    onSuccess: async () => {
      setShowPrepaymentWarning(false);
      setShowCreate(false);
      setSelected(new Set());
      setScheduledShipDate('');
      setNote('');
      setError(null);
      await invalidate();
    },
    onError: setError,
  });

  const submitCreate = () => {
    setError(null);
    if (order.paymentStatus !== '入金済み') {
      setShowPrepaymentWarning(true);
      return;
    }
    createMutation.mutate(false);
  };

  const updateMutation = useMutation({
    mutationFn: (po: PurchaseOrder) => updatePurchaseOrder(po.id, {
      supplierId: po.supplierId,
      orderedDate: po.orderedDate || todayInputValue(),
      scheduledShipDate: po.scheduledShipDate,
      confirmedShipDate: po.confirmedShipDate,
      currency: po.currency,
      note: po.note,
      boxStatus: po.boxStatus,
      packingListStatus: po.packingListStatus,
      payoneerSubmittedDate: po.payoneerSubmittedDate,
      lines: po.lines.map((line) => ({ id: line.id, quantity: line.quantity, unitCost: line.unitCost ?? 0 })),
      newSalesOrderLineIds: [...additionalLineIds],
    }),
    onSuccess: async () => { setEditing(null); setAdditionalLineIds(new Set()); setError(null); await invalidate(); },
    onError: setError,
  });

  const cancelMutation = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) => cancelPurchaseOrder(id, reason),
    onSuccess: invalidate,
    onError: setError,
  });
  const deleteMutation = useMutation({
    mutationFn: deletePurchaseOrder,
    onSuccess: invalidate,
    onError: setError,
  });

  return <section className="card">
    <div className="card-header">
      <div><h2 className="card-title">発注情報</h2><p className="card-subtitle">受注明細から発注を作成・変更できます</p></div>
      <div className="btn-row">
        {eligible.length > 0 ? <button type="button" className="btn btn-primary btn-sm" onClick={() => setShowCreate((value) => !value)}>{showCreate ? '閉じる' : '＋ 発注を作成'}</button> : null}
        <Link className="btn btn-secondary btn-sm" to={`/purchase-orders?orderId=${order.id}`}>発注管理を開く ↗</Link>
      </div>
    </div>
    {error ? <div className="card-pad"><ErrorAlert error={error} /></div> : null}
    {showCreate ? <div className="card-pad" style={{ background: '#f8fafc' }}>
      <h3 className="section-title">発注する受注明細</h3>
      <div className="stack">
        {eligible.map((line) => <label key={line.id} className="inline">
          <input type="checkbox" checked={selected.has(line.id)} onChange={(event) => setSelected((current) => { const next = new Set(current); if (event.target.checked) next.add(line.id); else next.delete(line.id); return next; })} />
          <span>{line.productCode} {line.productName} × {formatNumber(line.quantity)}</span>
        </label>)}
      </div>
      <div className="form-grid" style={{ marginTop: 12 }}>
        <div className="field"><label htmlFor="poScheduledDate">納期予定日</label><input id="poScheduledDate" type="date" value={scheduledShipDate} onChange={(event) => setScheduledShipDate(event.target.value)} /></div>
        <div className="field span-2"><label htmlFor="poCreateNote">備考</label><input id="poCreateNote" value={note} onChange={(event) => setNote(event.target.value)} /></div>
      </div>
      <div className="btn-row" style={{ marginTop: 12, justifyContent: 'flex-end' }}><button type="button" className="btn btn-primary btn-sm" disabled={selected.size === 0 || createMutation.isPending} onClick={submitCreate}>{createMutation.isPending ? '作成中…' : '発注を作成・確定'}</button></div>
    </div> : null}
    {editing ? <div className="card-pad" style={{ background: '#f8fafc' }}>
      <h3 className="section-title">発注 {editing.poNo} を変更</h3>
      <div className="form-grid three">
        <div className="field"><label>発注日</label><input type="date" value={editing.orderedDate} onChange={(event) => setEditing({ ...editing, orderedDate: event.target.value })} /></div>
        <div className="field"><label>納期予定日</label><input type="date" value={editing.scheduledShipDate ?? ''} onChange={(event) => setEditing({ ...editing, scheduledShipDate: event.target.value || null })} /></div>
        <div className="field"><label>納期確定日</label><input type="date" value={editing.confirmedShipDate ?? ''} onChange={(event) => setEditing({ ...editing, confirmedShipDate: event.target.value || null })} /></div>
        <div className="field"><label>通貨</label><input value={editing.currency} maxLength={3} onChange={(event) => setEditing({ ...editing, currency: event.target.value.toUpperCase() })} /></div>
        <div className="field span-2"><label>備考</label><input value={editing.note ?? ''} onChange={(event) => setEditing({ ...editing, note: event.target.value || null })} /></div>
      </div>
      <div className="table-wrap" style={{ marginTop: 12 }}><table className="data-table purchase-order-edit-lines"><thead><tr><th>製品</th><th>数量</th><th>仕入単価</th></tr></thead><tbody>{editing.lines.map((line) => <tr key={line.id}><td>{line.productName}</td><td><input aria-label={`${line.productName}の数量`} type="number" min={1} value={line.quantity} onChange={(event) => setEditing({ ...editing, lines: editing.lines.map((item) => item.id === line.id ? { ...item, quantity: Number(event.target.value) } : item) })} /></td><td><input aria-label={`${line.productName}の仕入単価`} type="number" min={0} value={line.unitCost ?? 0} onChange={(event) => setEditing({ ...editing, lines: editing.lines.map((item) => item.id === line.id ? { ...item, unitCost: Number(event.target.value) } : item) })} /></td></tr>)}</tbody></table></div>
      <div className="purchase-order-add-lines">
        <h3 className="section-title">発注する製品を追加</h3>
        {eligible.filter((line) => line.supplierId === editing.supplierId).length === 0 ? <p className="subtle">追加できる未発注製品はありません。先に受注明細で製品を追加してください。</p> : <div className="stack">{eligible.filter((line) => line.supplierId === editing.supplierId).map((line) => <label key={line.id} className="inline"><input type="checkbox" checked={additionalLineIds.has(line.id)} onChange={(event) => setAdditionalLineIds((current) => { const next = new Set(current); if (event.target.checked) next.add(line.id); else next.delete(line.id); return next; })} /><span>{line.productCode} {line.productName} × {formatNumber(line.quantity)}</span></label>)}</div>}
      </div>
      <div className="btn-row" style={{ marginTop: 12, justifyContent: 'flex-end' }}><button type="button" className="btn btn-secondary btn-sm" onClick={() => { setEditing(null); setAdditionalLineIds(new Set()); }}>キャンセル</button><button type="button" className="btn btn-primary btn-sm" disabled={updateMutation.isPending} onClick={() => updateMutation.mutate(editing)}>保存</button></div>
    </div> : null}
    {purchaseOrders.length === 0 ? <div className="empty-state">まだ発注がありません</div> : <div className="table-wrap"><table className="data-table"><thead><tr><th>発注番号</th><th>仕入先</th><th>発注日</th><th>納期予定日</th><th>納期確定日</th><th>状態</th><th className="align-right">数量</th><th className="align-right">金額</th><th>操作</th></tr></thead><tbody>{purchaseOrders.map((po) => <tr key={po.id}><td className="mono">{po.poNo}</td><td>{po.supplierName ?? '—'}</td><td>{formatDate(po.orderedDate)}</td><td>{formatDate(po.scheduledShipDate ?? po.promisedDate)}</td><td>{formatDate(po.confirmedShipDate)}</td><td><StatusPill status={po.status} /></td><td className="align-right">{formatNumber(po.lines.reduce((sum, line) => sum + line.quantity, 0))}</td><td className="align-right amount">{formatCurrency(po.totalAmount, po.currency)}</td><td className="nowrap"><button type="button" className="btn btn-secondary btn-sm" onClick={() => { setEditing(structuredClone(po)); setAdditionalLineIds(new Set()); }}>変更</button>{po.status !== '取消' ? <button type="button" className="btn btn-danger btn-sm" onClick={() => { const reason = window.prompt('取消理由を入力してください'); if (reason?.trim()) cancelMutation.mutate({ id: po.id, reason: reason.trim() }); }}>取消</button> : null}<button type="button" className="btn btn-danger btn-sm" onClick={() => { if (window.confirm(`発注 ${po.poNo} を削除しますか？`)) deleteMutation.mutate(po.id); }}>削除</button></td></tr>)}</tbody></table></div>}
    {showPrepaymentWarning ? <PrepaymentPurchaseConfirmDialog pending={createMutation.isPending} onCancel={() => setShowPrepaymentWarning(false)} onConfirm={() => createMutation.mutate(true)} /> : null}
  </section>;
}
