import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ErrorAlert } from '../../../components/elements/StateViews';
import { StatusPill } from '../../../components/elements/StatusPill';
import { getProducts } from '../../master/api/masterApi';
import {
  addSalesOrderLine,
  cancelSalesOrderLines,
  updateSalesOrderLine,
} from '../api/salesOrdersApi';
import { formatCurrency, formatNumber } from '../../../lib/format';
import type { SalesOrder, SalesOrderLine } from '../../../types/api';

interface LineForm {
  productId: string;
  quantity: number;
  orderUnit: string;
  pieceQty: string;
  productNote: string;
}

function formFromLine(line?: SalesOrderLine): LineForm {
  return {
    productId: line?.productId ?? '',
    quantity: line?.quantity ?? 1,
    orderUnit: line?.orderUnit ?? '',
    pieceQty: line?.pieceQty == null ? '' : String(line.pieceQty),
    productNote: line?.productNote ?? '',
  };
}

function priceSourceText(source: SalesOrderLine['priceSource']): string {
  if (source === 'customer_price') return '顧客別単価';
  if (source === 'discount_rate') return '年間数量割引';
  if (source === 'product_new_price') return '製品新価格';
  if (source === 'standard') return '標準単価';
  if (source === 'adjustment') return '送料・値引き';
  if (source === 'manual') return '手動設定';
  return '—';
}

export function OrderLinesEditor({ order }: { order: SalesOrder }) {
  const queryClient = useQueryClient();
  const productsQuery = useQuery({ queryKey: ['products'], queryFn: getProducts });
  const [editingId, setEditingId] = useState<string | 'new' | null>(null);
  const [form, setForm] = useState<LineForm>(formFromLine());
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [error, setError] = useState<unknown>(null);

  const invalidate = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['sales-order-detail', order.id] }),
      queryClient.invalidateQueries({ queryKey: ['sales-orders'] }),
      queryClient.invalidateQueries({ queryKey: ['dashboard-kpis'] }),
      queryClient.invalidateQueries({ queryKey: ['purchase-orders'] }),
      queryClient.invalidateQueries({ queryKey: ['invoices'] }),
    ]);
  };

  const saveMutation = useMutation({
    mutationFn: () => {
      if (!form.productId) throw new Error('製品を選択してください');
      const payload = {
        productId: form.productId,
        quantity: form.quantity,
        orderUnit: form.orderUnit || null,
        pieceQty: form.pieceQty.trim() === '' ? null : Number(form.pieceQty),
        productNote: form.productNote || null,
      };
      return editingId === 'new'
        ? addSalesOrderLine(order.id, payload)
        : updateSalesOrderLine(order.id, editingId as string, payload);
    },
    onSuccess: async () => {
      setEditingId(null);
      setError(null);
      await invalidate();
    },
    onError: setError,
  });

  const cancelMutation = useMutation({
    mutationFn: ({ lineIds, reason }: { lineIds: string[]; reason: string }) =>
      cancelSalesOrderLines(order.id, lineIds, reason),
    onSuccess: async () => {
      setSelected(new Set());
      setError(null);
      await invalidate();
    },
    onError: setError,
  });

  useEffect(() => {
    setSelected((current) => new Set([...current].filter((id) => order.lines.some((line) => line.id === id))));
  }, [order.lines]);

  const products = productsQuery.data?.items ?? [];
  const selectedProduct = useMemo(
    () => products.find((product) => product.id === form.productId),
    [form.productId, products],
  );

  const startEdit = (line?: SalesOrderLine) => {
    setEditingId(line?.id ?? 'new');
    setForm(formFromLine(line));
    setError(null);
  };

  const requestCancel = (lineIds: string[]) => {
    const reason = window.prompt('取消理由を入力してください');
    if (reason?.trim()) cancelMutation.mutate({ lineIds, reason: reason.trim() });
  };

  return (
    <section className="card">
      <div className="card-header">
        <div>
          <h2 className="card-title">受注明細</h2>
          <p className="card-subtitle">未請求・未発注・未出荷の明細は追加、変更、個別取消ができます</p>
        </div>
        <div className="btn-row">
          {selected.size > 0 ? (
            <button type="button" className="btn btn-danger btn-sm" onClick={() => requestCancel([...selected])}>
              選択した製品を取消（{selected.size}件）
            </button>
          ) : null}
          <button type="button" className="btn btn-primary btn-sm" onClick={() => startEdit()}>
            ＋ 製品を追加
          </button>
        </div>
      </div>

      {error ? <div className="card-pad"><ErrorAlert error={error} /></div> : null}
      {editingId ? (
        <div className="card-pad order-line-editor">
          <h3 className="section-title">{editingId === 'new' ? '製品を追加' : '受注明細を変更'}</h3>
          <div className="form-grid three">
            <div className="field span-2">
              <label htmlFor="lineProduct">製品 *</label>
              <select
                id="lineProduct"
                value={form.productId}
                onChange={(event) => {
                  const product = products.find((item) => item.id === event.target.value);
                  setForm((current) => ({
                    ...current,
                    productId: event.target.value,
                    orderUnit: product?.unit ?? current.orderUnit,
                    pieceQty: product ? String(current.quantity * product.packQty) : current.pieceQty,
                  }));
                }}
              >
                <option value="">選択してください</option>
                {products.filter((product) => product.isActive).map((product) => (
                  <option key={product.id} value={product.id}>{product.productCode}：{product.productName}</option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="lineQuantity">数量 *</label>
              <input id="lineQuantity" type="number" min={1} step={1} value={form.quantity} onChange={(event) => {
                const quantity = Number(event.target.value);
                setForm((current) => ({
                  ...current,
                  quantity,
                  pieceQty: selectedProduct ? String(quantity * selectedProduct.packQty) : current.pieceQty,
                }));
              }} />
            </div>
            <div className="field">
              <label htmlFor="lineUnit">注文単位</label>
              <input id="lineUnit" value={form.orderUnit} onChange={(event) => setForm({ ...form, orderUnit: event.target.value })} />
            </div>
            <div className="field">
              <label htmlFor="linePieceQty">本数</label>
              <input id="linePieceQty" type="number" min={0} step={1} value={form.pieceQty} onChange={(event) => setForm({ ...form, pieceQty: event.target.value })} />
            </div>
            <div className="field">
              <label htmlFor="lineNote">製品備考</label>
              <input id="lineNote" value={form.productNote} onChange={(event) => setForm({ ...form, productNote: event.target.value })} />
            </div>
          </div>
          <div className="btn-row" style={{ marginTop: 12, justifyContent: 'flex-end' }}>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setEditingId(null)}>キャンセル</button>
            <button type="button" className="btn btn-primary btn-sm" disabled={saveMutation.isPending} onClick={() => saveMutation.mutate()}>
              {saveMutation.isPending ? '保存中…' : '保存'}
            </button>
          </div>
        </div>
      ) : null}

      <div className="table-wrap">
        <table className="data-table">
          <thead><tr><th /><th>製品</th><th className="align-right">数量</th><th>単位</th><th className="align-right">本数</th><th>製品備考</th><th className="align-right">確定単価</th><th className="align-right">標準単価</th><th>価格根拠</th><th className="align-right">金額</th><th>状態</th><th>操作</th></tr></thead>
          <tbody>
            {order.lines.map((line) => (
              <tr key={line.id} className={line.lineStatus === '取消' ? 'is-cancelled-row' : undefined}>
                <td><input type="checkbox" aria-label={`${line.productName ?? '製品'}を選択`} disabled={line.lineStatus === '取消'} checked={selected.has(line.id)} onChange={(event) => setSelected((current) => {
                  const next = new Set(current);
                  if (event.target.checked) next.add(line.id); else next.delete(line.id);
                  return next;
                })} /></td>
                <td><strong>{line.productName}</strong><div className="subtle">{line.productCode}</div></td>
                <td className="align-right">{formatNumber(line.quantity)}</td>
                <td>{line.orderUnit ?? '—'}</td>
                <td className="align-right">{line.pieceQty == null ? '—' : formatNumber(line.pieceQty)}</td>
                <td>{line.productNote ?? '—'}</td>
                <td className="align-right amount">{formatCurrency(line.unitPrice, line.currency)}</td>
                <td className="align-right">{line.listUnitPrice == null ? '—' : formatCurrency(line.listUnitPrice, line.currency)}</td>
                <td>{priceSourceText(line.priceSource)}</td>
                <td className="align-right amount">{formatCurrency(line.quantity * line.unitPrice, line.currency)}</td>
                <td><StatusPill status={line.lineStatus} /></td>
                <td className="nowrap">
                  {line.lineStatus !== '取消' ? <>
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => startEdit(line)}>変更</button>{' '}
                    <button type="button" className="btn btn-danger btn-sm" onClick={() => requestCancel([line.id])}>取消</button>
                  </> : '—'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
