import { StatusPill } from '../../../components/elements/StatusPill';
import { EmptyState } from '../../../components/elements/StateViews';
import { DESIGN_TOKENS } from '../../../lib/designTokens';
import { formatCurrency, formatNumber, formatShortDate } from '../../../lib/format';
import type { SalesOrderSummary } from '../../../types/api';

export function SalesOrdersTable({
  items,
  onOpen,
}: {
  items: SalesOrderSummary[];
  onOpen: (orderId: string) => void;
}) {
  if (items.length === 0) {
    return <EmptyState label="条件に一致する受注がありません" />;
  }
  return (
    <div className="table-wrap">
      <table className="data-table orders-table">
        <colgroup>
          <col className="order-col-date" />
          <col className="order-col-reception" />
          <col className="order-col-number" />
          <col className="order-col-status" />
          <col className="order-col-customer" />
          <col className="order-col-product" />
          <col className="order-col-amount" />
          <col className="order-col-delivery-date" />
          <col className="order-col-delivery-date" />
          <col className="order-col-payment" />
          <col className="order-col-note" />
          <col className="order-col-action" />
        </colgroup>
        <thead>
          <tr>
            <th>受注日</th>
            <th>受付No.</th>
            <th>受注番号</th>
            <th>状態</th>
            <th>顧客</th>
            <th>製品・数量</th>
            <th className="align-right">金額（税抜）</th>
            <th>納期予定日</th>
            <th>納期確定日</th>
            <th>請求状態</th>
            <th className="order-note-column">
              <span className="sr-only">経過メモ</span>
            </th>
            <th>
              <span style={{ position: 'absolute', left: -9999 }}>操作</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {items.map((item) => <SalesOrderRows key={item.id} item={item} onOpen={onOpen} />)}
        </tbody>
      </table>
    </div>
  );
}

function SalesOrderRows({ item, onOpen }: { item: SalesOrderSummary; onOpen: (orderId: string) => void }) {
  return (
      <tr>
                <td className="nowrap">{formatShortDate(item.orderDate)}</td>
                <td className="mono nowrap">{item.receptionNo != null ? String(item.receptionNo).padStart(6, '0') : '—'}</td>
                <td className="mono nowrap">
                  {item.orderNo}
                </td>
                <td>
                  <StatusPill status={item.status} />
                </td>
                <td className="clinic-name order-cell-ellipsis" title={item.customerName}>{item.customerName}</td>
                <td className="order-product-cell">
                  <div className="order-product-lines">
                    {(item.productLines ?? []).map((line) => (
                      <div
                        key={line.id}
                        className={line.lineStatus === '取消' ? 'order-product-line is-cancelled' : 'order-product-line'}
                      >
                        <span className="order-product-name">{line.productName}</span>
                        <span className="nowrap">
                          {' × '}{formatNumber(line.quantity)}{line.orderUnit ? ` ${line.orderUnit}` : ''}
                          {line.pieceQty !== null ? `（${formatNumber(line.pieceQty)}本）` : ''}
                          {line.lineStatus === '取消' ? '［取消］' : ''}
                        </span>
                      </div>
                    ))}
                  </div>
                </td>
                <td className="align-right amount nowrap">
                  {formatCurrency(item.totalAmount, item.currency)}
                </td>
                <td className="nowrap">{formatShortDate(item.scheduledShipDate ?? null)}</td>
                <td className="nowrap">{formatShortDate(item.confirmedShipDate ?? null)}</td>
                <td
                  className="nowrap"
                  style={{
                    fontWeight: 700,
                    color: DESIGN_TOKENS.paymentStatusColors[item.paymentStatus] ?? '#5B6B80',
                  }}
                >
                  {item.paymentStatus}
                </td>
                <td className="order-note-cell">
                  {item.statusNotes.length > 0 ? (
                    <div className="order-note-indicator">
                      <button
                        type="button"
                        className="order-note-icon"
                        aria-label={`経過メモ ${item.statusNotes.length}件`}
                        aria-describedby={`order-note-tooltip-${item.id}`}
                        title={item.statusNotes.map((note) => `${note.notedOn}: ${note.content}`).join('\n')}
                      >
                        !
                      </button>
                      <div id={`order-note-tooltip-${item.id}`} className="order-note-tooltip" role="tooltip">
                        <strong>経過メモ（{item.statusNotes.length}件）</strong>
                        <ul>
                          {item.statusNotes.map((note, index) => (
                            <li key={`${note.notedOn}-${index}`}>
                              <time>{formatShortDate(note.notedOn)}</time>
                              <span>{note.content}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  ) : null}
                </td>
                <td className="align-right">
                  <button
                    type="button"
                    className="btn-open"
                    onClick={() => onOpen(item.id)}
                    aria-haspopup="dialog"
                  >
                    開く
                  </button>
                </td>
      </tr>
  );
}
