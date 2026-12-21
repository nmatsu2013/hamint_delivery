import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { PageHeader } from '../components/elements/PageHeader';
import { CustomerPicker } from '../components/CustomerPicker';
import { ErrorAlert, LoadingState } from '../components/elements/StateViews';
import {
  getPurchaseOrderDocuments,
  updatePurchaseOrderDocumentStatus,
} from '../features/purchaseOrderDocuments/api/purchaseOrderDocumentsApi';
import { formatCurrency, formatDate, formatNumber } from '../lib/format';

export function PurchaseOrderDocumentsPage() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [customerId, setCustomerId] = useState('');
  const documentsQuery = useQuery({
    queryKey: ['purchase-order-documents', search, status, customerId],
    queryFn: () => getPurchaseOrderDocuments({
      search: search.trim() || undefined,
      status: status || undefined,
      customerId: customerId || undefined,
    }),
  });
  const statusMutation = useMutation({
    mutationFn: ({ id, nextStatus }: { id: string; nextStatus: '下書き' | '確定' }) =>
      updatePurchaseOrderDocumentStatus(id, nextStatus),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['purchase-order-documents'] }),
  });

  return (
    <main className="page purchase-document-list-page">
      <PageHeader
        eyebrow="PURCHASE ORDER DOCUMENTS"
        title="発注書"
        description="仕入先へ送付する発注書を作成・管理します。"
        showDate={false}
        actions={<Link className="btn btn-primary purchase-document-new" to="/purchase-documents/new">＋ 新規作成</Link>}
      />

      <section className="card">
        <div className="card-header purchase-document-list-header">
          <div>
            <h2 className="card-title">発注書一覧</h2>
            <p className="card-subtitle">{formatNumber(documentsQuery.data?.total ?? 0)}件</p>
          </div>
          <div className="purchase-document-filters">
            <div className="field purchase-document-customer-filter">
              <span>顧客</span>
              <CustomerPicker value={customerId} onChange={setCustomerId} emptyLabel="すべての顧客" compact allowClear />
            </div>
            <label className="field">
              <span>検索</span>
              <input type="search" value={search} placeholder="発注書番号・宛先を検索" onChange={(event) => setSearch(event.target.value)} />
            </label>
            <label className="field">
              <span>状態</span>
              <select value={status} onChange={(event) => setStatus(event.target.value)}>
                <option value="">すべて</option>
                <option value="下書き">下書き</option>
                <option value="確定">確定</option>
              </select>
            </label>
          </div>
        </div>
        {documentsQuery.isLoading ? <LoadingState /> : null}
        {documentsQuery.isError ? <div className="card-pad"><ErrorAlert error={documentsQuery.error} /></div> : null}
        {statusMutation.isError ? <div className="card-pad"><ErrorAlert error={statusMutation.error} /></div> : null}
        {documentsQuery.data && documentsQuery.data.items.length > 0 ? (
          <div className="table-wrap">
            <table className="data-table purchase-document-table">
              <colgroup>
                <col className="purchase-document-col-number" />
                <col className="purchase-document-col-date" />
                <col className="purchase-document-col-supplier" />
                <col className="purchase-document-col-recipient" />
                <col className="purchase-document-col-lines" />
                <col className="purchase-document-col-amount" />
                <col className="purchase-document-col-status" />
                <col className="purchase-document-col-actions" />
              </colgroup>
              <thead><tr><th>発注書番号</th><th>発注日</th><th>宛先</th><th>納品先</th><th>明細</th><th className="align-right">発注金額</th><th>状態</th><th aria-label="操作" /></tr></thead>
              <tbody>
                {documentsQuery.data.items.map((document) => (
                  <tr key={document.id}>
                    <td className="mono purchase-document-ellipsis" title={document.documentNo}>{document.documentNo}</td>
                    <td className="nowrap">{formatDate(document.orderDate)}</td>
                    <td className="purchase-document-ellipsis" title={document.supplierName}><strong>{document.supplierName}</strong></td>
                    <td className="purchase-document-ellipsis" title={document.recipientCompany || '—'}>{document.recipientCompany || '—'}</td>
                    <td className="nowrap">{formatNumber(document.lineCount)}品</td>
                    <td className="align-right amount">{formatCurrency(document.totalAmount, document.currency)}</td>
                    <td><span className={`purchase-document-status ${document.status === '確定' ? 'is-final' : ''}`}>{document.status}</span></td>
                    <td className="align-right purchase-document-actions">
                      <Link className="btn btn-secondary btn-sm" to={`/purchase-documents/${document.id}`}>編集</Link>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        disabled={statusMutation.isPending}
                        onClick={() => statusMutation.mutate({
                          id: document.id,
                          nextStatus: document.status === '確定' ? '下書き' : '確定',
                        })}
                      >
                        {document.status === '確定' ? '確定取消' : '確定'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
        {documentsQuery.data && documentsQuery.data.items.length === 0 ? (
          <div className="empty-state"><strong>発注書はまだありません。</strong><br />右上の「新規作成」から最初の発注書を作成できます。</div>
        ) : null}
      </section>
    </main>
  );
}
