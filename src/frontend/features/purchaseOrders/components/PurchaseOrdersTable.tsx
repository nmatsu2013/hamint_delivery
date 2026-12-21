import { StatusPill } from '../../../components/elements/StatusPill';
import { formatCurrency, formatDate, formatNumber } from '../../../lib/format';
import type { PurchaseOrderSummary } from '../../../types/api';

export function PurchaseOrdersTable({
  items,
  showAmount,
  onEdit,
  onDelete,
}: {
  items: PurchaseOrderSummary[];
  showAmount: boolean;
  onEdit?: (po: PurchaseOrderSummary) => void;
  onDelete?: (po: PurchaseOrderSummary) => void;
}) {
  if (items.length === 0) {
    return <div className="empty-state">発注はまだありません</div>;
  }
  return (
    <div className="table-wrap">
      <table className="data-table">
        <thead>
          <tr>
            <th>発注番号</th>
            <th>受注番号</th>
            <th>仕入先</th>
            <th>発注日</th>
            <th>納期予定日</th>
            <th>納期確定日</th>
            <th>状態</th>
            <th>箱</th>
            <th>PL</th>
            <th className="align-right">明細</th>
            <th className="align-right">数量</th>
            {showAmount ? <th className="align-right">金額</th> : null}
            {onEdit || onDelete ? <th /> : null}
          </tr>
        </thead>
        <tbody>
          {items.map((po) => (
            <tr key={po.id}>
              <td className="mono">{po.poNo}</td>
              <td className="mono">{po.salesOrderNo ?? '—'}</td>
              <td>{po.supplierName}</td>
              <td className="nowrap">{formatDate(po.orderedDate)}</td>
              <td className="nowrap">{formatDate(po.scheduledShipDate ?? po.promisedDate)}</td>
              <td className="nowrap">{formatDate(po.confirmedShipDate ?? null)}</td>
              <td>
                <StatusPill status={po.status} />
              </td>
              <td>{po.boxStatus ?? '—'}</td>
              <td>{po.packingListStatus ?? '—'}</td>
              <td className="align-right">{formatNumber(po.lineCount)}</td>
              <td className="align-right">{formatNumber(po.totalQuantity)}</td>
              {showAmount ? (
                <td className="align-right amount">
                  {formatCurrency(po.totalAmount, po.currency)}
                </td>
              ) : null}
              {onEdit || onDelete ? (
                <td className="align-right">
                  <div className="inline" style={{ gap: 6, justifyContent: 'flex-end' }}>
                    {onEdit ? (
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => onEdit(po)}
                      >
                        編集
                      </button>
                    ) : null}
                    {onDelete ? (
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        onClick={() => onDelete(po)}
                      >
                        削除
                      </button>
                    ) : null}
                  </div>
                </td>
              ) : null}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
