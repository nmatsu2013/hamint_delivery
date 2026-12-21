import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ErrorAlert, LoadingState } from '../../../components/elements/StateViews';
import { getSalesOrderHistory } from '../api/salesOrdersApi';

const TABLE_LABELS: Record<string, string> = {
  sales_orders: '受注',
  sales_order_lines: '受注明細',
  sales_order_line_cancellations: '受注明細取消',
  purchase_orders: '発注',
  purchase_order_lines: '発注明細',
  invoices: '請求',
  invoice_lines: '請求明細',
  payments: '入金',
  payment_corrections: '入金訂正',
  payment_cancellations: '入金取消',
  shipments: '輸送・配送',
  shipment_lines: '輸送明細',
  shipment_delivery_date_corrections: '納品日訂正',
  import_applications: '輸入申請',
};

function operationLabel(action: string): string {
  if (action === 'INSERT') return '作成';
  if (action === 'DELETE') return '削除';
  return '変更';
}

function summarize(value: Record<string, unknown> | null): string {
  if (!value) return '—';
  const important = ['reason', 'status', 'line_status', 'amount', 'paid_amount', 'delivered_date', 'quantity'];
  const entries = Object.entries(value).filter(([key]) => important.includes(key));
  const selected = entries.length > 0 ? entries : Object.entries(value).slice(0, 4);
  return selected.map(([key, item]) => `${key}: ${String(item ?? '—')}`).join(' / ') || '—';
}

export function OrderHistoryPanel({ orderId }: { orderId: string }) {
  const [open, setOpen] = useState(false);
  const query = useQuery({
    queryKey: ['sales-order-history', orderId],
    queryFn: () => getSalesOrderHistory(orderId),
    enabled: open,
  });
  const items = (query.data?.items ?? []).filter((item) => item.userId !== null);
  return <section className="card">
    <div className="card-header">
      <div><h2 className="card-title">変更履歴</h2><p className="card-subtitle">受注・発注・請求・入金・輸送の監査記録</p></div>
      <button type="button" className="btn btn-secondary btn-sm" onClick={() => setOpen((value) => !value)}>{open ? '閉じる' : '履歴を表示'}</button>
    </div>
    {open && query.isLoading ? <LoadingState /> : null}
    {open && query.isError ? <div className="card-pad"><ErrorAlert error={query.error} /></div> : null}
    {open && query.data ? items.length === 0 ? <div className="empty-state">利用者による変更履歴はありません</div> : <div className="table-wrap"><table className="data-table"><thead><tr><th>変更日時</th><th>対象</th><th>操作</th><th>変更者ID</th><th>内容</th></tr></thead><tbody>{items.map((item) => <tr key={item.id}><td className="nowrap">{new Date(item.createdAt).toLocaleString('ja-JP')}</td><td>{TABLE_LABELS[item.tableName] ?? item.tableName}<div className="subtle mono">{item.recordId}</div></td><td>{operationLabel(item.action)}</td><td className="mono">{item.userId}</td><td>{summarize(item.newData)}</td></tr>)}</tbody></table></div> : null}
  </section>;
}
