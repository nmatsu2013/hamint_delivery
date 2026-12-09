import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { PageHeader } from '../components/elements/PageHeader';
import { OptionSelect } from '../components/elements/OptionSelect';
import { ErrorAlert, LoadingState } from '../components/elements/StateViews';
import { getOrderManagement } from '../features/orderManagement/api/orderManagementApi';
import { formatCurrency, formatDate, formatNumber } from '../lib/format';

export function OrderManagementPage() {
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [salesRep, setSalesRep] = useState<string | null>(null);
  const [orderDateFrom, setOrderDateFrom] = useState('');
  const [orderDateTo, setOrderDateTo] = useState('');
  const [alert, setAlert] = useState<'' | 'unpaid_overdue' | 'undelivered' | 'no_invoice_sent'>('');

  const query = useQuery({
    queryKey: ['order-management', search, salesRep, orderDateFrom, orderDateTo, alert],
    queryFn: () =>
      getOrderManagement({
        search: search.trim() || undefined,
        salesRep: salesRep || undefined,
        orderDateFrom: orderDateFrom || undefined,
        orderDateTo: orderDateTo || undefined,
        alert: alert || undefined,
        limit: 200,
      }),
  });

  const items = query.data?.items ?? [];

  const stickyCol1: React.CSSProperties = {
    position: 'sticky',
    left: 0,
    zIndex: 2,
    background: '#fff',
    minWidth: 130,
    maxWidth: 130,
  };
  const stickyCol2: React.CSSProperties = {
    position: 'sticky',
    left: 130,
    zIndex: 2,
    background: '#fff',
    minWidth: 170,
    maxWidth: 170,
  };
  const stickyCol3: React.CSSProperties = {
    position: 'sticky',
    left: 300,
    zIndex: 2,
    background: '#fff',
    minWidth: 190,
    maxWidth: 190,
    boxShadow: '2px 0 4px rgba(15, 23, 42, 0.06)',
  };
  const stickyHeaderBg = { background: '#f1f5f9', zIndex: 3 };

  return (
    <main className="page">
      <PageHeader
        eyebrow="ORDER MANAGEMENT SHEET"
        title="オーダー管理表"
        description="受注から請求・入金・発注・薬監・輸送・配達までを一覧で確認します（行クリックで受注詳細へ）。"
        showDate={false}
      />

      <section className="card card-pad">
        <div className="form-grid">
          <div className="field span-2">
            <label htmlFor="omSearch">キーワード検索</label>
            <input
              id="omSearch"
              type="text"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="施設名・請求番号・発注番号・商品名・AWB・記号"
            />
          </div>
          <div className="field">
            <label>営業担当</label>
            <OptionSelect
              listKey="sales_rep"
              value={salesRep}
              onChange={setSalesRep}
              emptyLabel="すべて"
            />
          </div>
          <div className="field">
            <label htmlFor="omAlert">アラート絞り込み</label>
            <select
              id="omAlert"
              value={alert}
              onChange={(event) =>
                setAlert(
                  event.target.value as
                    | ''
                    | 'unpaid_overdue'
                    | 'undelivered'
                    | 'no_invoice_sent',
                )
              }
            >
              <option value="">すべて</option>
              <option value="unpaid_overdue">未入金（アラート期限超過）</option>
              <option value="undelivered">発送済・未配達</option>
              <option value="no_invoice_sent">請求書未送付</option>
            </select>
          </div>
          <div className="field">
            <label htmlFor="omFrom">受注日（開始）</label>
            <input
              id="omFrom"
              type="date"
              value={orderDateFrom}
              onChange={(event) => setOrderDateFrom(event.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="omTo">受注日（終了）</label>
            <input
              id="omTo"
              type="date"
              value={orderDateTo}
              onChange={(event) => setOrderDateTo(event.target.value)}
            />
          </div>
        </div>
      </section>

      <section className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">一覧（{query.data?.total ?? 0}件）</h2>
            <p className="card-subtitle">左3列（請求番号・施設名・商品名）は横スクロール時に固定されます</p>
          </div>
        </div>
        {query.isLoading ? <LoadingState /> : null}
        {query.isError ? (
          <div className="card-pad">
            <ErrorAlert error={query.error} />
          </div>
        ) : null}
        {query.data ? (
          items.length === 0 ? (
            <div className="empty-state">該当するデータはありません</div>
          ) : (
            <div className="table-wrap" style={{ overflowX: 'auto' }}>
              <table className="data-table" style={{ minWidth: 3200 }}>
                <thead>
                  <tr>
                    <th colSpan={13} style={{ background: '#e2e8f0', textAlign: 'center' }}>
                      受注・製品
                    </th>
                    <th colSpan={9} style={{ background: '#dbeafe', textAlign: 'center' }}>
                      請求・入金
                    </th>
                    <th colSpan={5} style={{ background: '#dcfce7', textAlign: 'center' }}>
                      発注・梱包
                    </th>
                    <th colSpan={4} style={{ background: '#fef3c7', textAlign: 'center' }}>
                      薬監（輸入申請）
                    </th>
                    <th colSpan={12} style={{ background: '#ede9fe', textAlign: 'center' }}>
                      輸送・配達・メモ
                    </th>
                  </tr>
                  <tr>
                    <th style={{ ...stickyCol1, ...stickyHeaderBg }}>請求番号</th>
                    <th style={{ ...stickyCol2, ...stickyHeaderBg }}>施設名</th>
                    <th style={{ ...stickyCol3, ...stickyHeaderBg }}>商品名</th>
                    <th>記号</th>
                    <th>営業</th>
                    <th className="align-right">数量</th>
                    <th>単位</th>
                    <th className="align-right">本数</th>
                    <th>請求・輸入備考</th>
                    <th>製品備考</th>
                    <th>在庫確認</th>
                    <th>受注日</th>
                    <th>受注方法</th>

                    <th>請求送付日</th>
                    <th>送付方法</th>
                    <th>アラート日</th>
                    <th>支払期限</th>
                    <th>振込み名義</th>
                    <th className="align-right">請求金額</th>
                    <th>入金通知日</th>
                    <th>入金日</th>
                    <th>入金+21日</th>

                    <th>発注日</th>
                    <th>発注番号</th>
                    <th>取引区分</th>
                    <th>箱</th>
                    <th>PL</th>

                    <th>薬監送付日</th>
                    <th>厚生局番号</th>
                    <th>薬監返送日</th>
                    <th>業者提出日</th>

                    <th>業者予約日</th>
                    <th>輸送業者</th>
                    <th>発送予定日</th>
                    <th>発送日</th>
                    <th>配達予定日</th>
                    <th>AWB</th>
                    <th>配達日</th>
                    <th>配送備考</th>
                    <th>地域</th>
                    <th>受注+21日</th>
                    <th>製品コード</th>
                    <th>payoneer</th>
                    <th>経過メモ</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((row) => (
                    <tr
                      key={row.salesOrderLineId}
                      onClick={() => navigate(`/orders/${row.salesOrderId}`)}
                      style={{ cursor: 'pointer' }}
                    >
                      <td className="mono nowrap" style={stickyCol1}>
                        {row.invoiceUrl ? (
                          <a
                            href={row.invoiceUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            style={{ color: 'var(--accent)', textDecoration: 'underline' }}
                          >
                            {row.invoiceNo ?? 'リンク'}
                          </a>
                        ) : (
                          row.invoiceNo ?? '—'
                        )}
                      </td>
                      <td style={stickyCol2}>{row.clinicName}</td>
                      <td style={stickyCol3}>{row.productName}</td>
                      <td>{row.customerSymbol ?? '—'}</td>
                      <td>{row.salesRep ?? '—'}</td>
                      <td className="align-right">{formatNumber(row.quantity)}</td>
                      <td>{row.orderUnit ?? '—'}</td>
                      <td className="align-right">
                        {row.pieceQty !== null ? formatNumber(row.pieceQty) : '—'}
                      </td>
                      <td>{row.billingNote ?? '—'}</td>
                      <td>{row.productNote ?? '—'}</td>
                      <td>{row.stockCheckStatus ?? '—'}</td>
                      <td className="nowrap">{formatDate(row.orderDate)}</td>
                      <td>{row.orderChannel ?? '—'}</td>

                      <td className="nowrap">{formatDate(row.invoiceSentDate)}</td>
                      <td>{row.invoiceSendMethod ?? '—'}</td>
                      <td className="nowrap">{formatDate(row.paymentAlertDate)}</td>
                      <td className="nowrap">{formatDate(row.dueDate)}</td>
                      <td>{row.transferName ?? '—'}</td>
                      <td className="align-right amount">
                        {row.invoiceAmount !== null
                          ? formatCurrency(row.invoiceAmount, 'JPY')
                          : '—'}
                      </td>
                      <td className="nowrap">{formatDate(row.paymentNotifiedDate)}</td>
                      <td className="nowrap">{formatDate(row.paidDate)}</td>
                      <td className="nowrap">{formatDate(row.paidPlus21Date)}</td>

                      <td className="nowrap">{formatDate(row.poOrderedDate)}</td>
                      <td className="mono">{row.poNo ?? '—'}</td>
                      <td>{row.dealType ?? '—'}</td>
                      <td>{row.boxStatus ?? '—'}</td>
                      <td>{row.packingListStatus ?? '—'}</td>

                      <td className="nowrap">{formatDate(row.importDocsSentDate)}</td>
                      <td className="mono">{row.mhlwApplicationNo ?? '—'}</td>
                      <td className="nowrap">{formatDate(row.importDocsReturnedDate)}</td>
                      <td className="nowrap">{formatDate(row.carrierSubmittedDate)}</td>

                      <td className="nowrap">{formatDate(row.carrierBookedDate)}</td>
                      <td>{row.carrier ?? '—'}</td>
                      <td className="nowrap">{formatDate(row.scheduledShipDate)}</td>
                      <td className="nowrap">{formatDate(row.shippedDate)}</td>
                      <td className="nowrap">{formatDate(row.scheduledDeliveryDate)}</td>
                      <td className="mono">{row.blAwbNo ?? '—'}</td>
                      <td className="nowrap">{formatDate(row.deliveredDate)}</td>
                      <td>{row.shippingNote ?? '—'}</td>
                      <td>{row.region ?? '—'}</td>
                      <td className="nowrap">{formatDate(row.orderPlus21Date)}</td>
                      <td className="mono">{row.productCode}</td>
                      <td className="nowrap">{formatDate(row.payoneerSubmittedDate)}</td>
                      <td style={{ whiteSpace: 'pre-line', minWidth: 200 }}>
                        {row.statusNotes ?? '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : null}
      </section>
    </main>
  );
}
