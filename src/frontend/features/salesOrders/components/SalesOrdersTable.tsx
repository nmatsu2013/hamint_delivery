import { Fragment, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { StatusPill } from '../../../components/elements/StatusPill';
import { EmptyState } from '../../../components/elements/StateViews';
import { DESIGN_TOKENS } from '../../../lib/designTokens';
import { formatCurrency, formatNumber, formatShortDate } from '../../../lib/format';
import type { SalesOrderSummary } from '../../../types/api';
import { getSalesOrderDetail } from '../api/salesOrdersApi';

const PROGRESS_BY_STATUS: Record<string, number> = {
  受付: 1,
  発注済: 2,
  '輸入・輸送中': 5,
  入荷済: 6,
  出荷済: 7,
  完了: 9,
  取消: 0,
};

function progressOf(status: string): number {
  return PROGRESS_BY_STATUS[status] ?? 1;
}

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
        <thead>
          <tr>
            <th>受注日</th>
            <th>受注番号</th>
            <th>状態</th>
            <th>進み具合</th>
            <th>顧客</th>
            <th>配送先</th>
            <th>主な製品</th>
            <th className="align-right">数量</th>
            <th className="align-right">金額（税抜）</th>
            <th>希望納期</th>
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
  const [expanded, setExpanded] = useState(false);
  const detailQuery = useQuery({
    queryKey: ['sales-order-detail', item.id],
    queryFn: () => getSalesOrderDetail(item.id),
    enabled: expanded,
  });
  const progress = progressOf(item.status);
  return (
    <Fragment>
      <tr>
                <td className="nowrap">{formatShortDate(item.orderDate)}</td>
                <td className="mono nowrap">
                  <button
                    type="button"
                    className="btn-open"
                    onClick={() => setExpanded((value) => !value)}
                    aria-expanded={expanded}
                    aria-controls={`order-lines-${item.id}`}
                    style={{ marginRight: 8 }}
                  >
                    {expanded ? '▾' : '▸'}
                  </button>
                  {item.orderNo}
                </td>
                <td>
                  <StatusPill status={item.status} />
                </td>
                <td>
                  <div
                    className="progress-bars"
                    role="img"
                    aria-label={`進み具合 ${progress}/9`}
                  >
                    {Array.from({ length: 9 }, (_, index) => (
                      <span
                        key={index}
                        className={
                          index < progress
                            ? `progress-seg filled seg-${index}`
                            : `progress-seg seg-${index}`
                        }
                        style={
                          index < progress
                            ? { backgroundColor: DESIGN_TOKENS.progressStepColors[index] }
                            : undefined
                        }
                      />
                    ))}
                    <span
                      className="progress-label"
                      style={{
                        fontWeight: progress > 0 ? 700 : 400,
                        color:
                          progress > 0
                            ? (DESIGN_TOKENS.progressStepTextColors?.[progress - 1] ??
                              DESIGN_TOKENS.progressStepColors[progress - 1])
                            : '#5B6B80',
                      }}
                    >
                      {progress}/9
                    </span>
                  </div>
                </td>
                <td className="clinic-name nowrap">{item.customerName}</td>
                <td className="nowrap">{item.shipToName}</td>
                <td className="nowrap">
                  {item.mainProductName}
                  {item.lineCount > 1 ? ` ほか${item.lineCount - 1}点` : ''}
                </td>
                <td className="align-right nowrap">—</td>
                <td className="align-right amount nowrap">
                  {formatCurrency(item.totalAmount, item.currency)}
                </td>
                <td className="nowrap">{formatShortDate(item.requestedDate)}</td>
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
      {expanded ? (
        <tr id={`order-lines-${item.id}`} className="order-lines-accordion-row">
          <td colSpan={13} style={{ background: '#f8fafc', padding: '12px 24px' }}>
            {detailQuery.isLoading ? <span className="subtle">商品明細を読み込み中…</span> : null}
            {detailQuery.isError ? <span style={{ color: '#b91c1c' }}>商品明細を取得できませんでした</span> : null}
            {detailQuery.data ? (
              <table className="data-table" style={{ margin: 0 }}>
                <thead><tr><th>商品コード</th><th>商品名</th><th className="align-right">数量</th><th>単位</th></tr></thead>
                <tbody>
                  {detailQuery.data.order.lines.map((line) => (
                    <tr key={line.id}>
                      <td className="mono">{line.productCode ?? '—'}</td>
                      <td>{line.productName ?? '—'}</td>
                      <td className="align-right">{formatNumber(line.quantity)}</td>
                      <td>{line.orderUnit ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : null}
          </td>
        </tr>
      ) : null}
    </Fragment>
  );
}
