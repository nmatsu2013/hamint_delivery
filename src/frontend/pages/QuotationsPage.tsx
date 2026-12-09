import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { PageHeader } from '../components/elements/PageHeader';
import { OptionSelect } from '../components/elements/OptionSelect';
import { StatusPill } from '../components/elements/StatusPill';
import { ErrorAlert, LoadingState, SuccessAlert } from '../components/elements/StateViews';
import {
  getCustomers,
  getCustomerAddresses,
  getProducts,
} from '../features/master/api/masterApi';
import {
  convertQuotationToOrder,
  createQuotation,
  getQuotation,
  getQuotations,
  updateQuotation,
} from '../features/quotations/api/quotationsApi';
import { formatDate, formatNumber, todayInputValue } from '../lib/format';
import type { CreateQuotationLinePayload, QuotationSummary } from '../types/api';

interface EditableQuotationLine {
  key: string;
  productId: string;
  quantity: number;
  orderUnit: string | null;
  pieceQty: string;
  unitPrice: string;
  lineNote: string;
}

function newQuotationLine(): EditableQuotationLine {
  return {
    key: crypto.randomUUID(),
    productId: '',
    quantity: 1,
    orderUnit: null,
    pieceQty: '',
    unitPrice: '',
    lineNote: '',
  };
}

export function QuotationsPage() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'' | '未送付' | '送付済' | '受注済'>('');

  // 作成・編集フォーム
  const [editingId, setEditingId] = useState<string | null>(null);
  const [customerId, setCustomerId] = useState('');
  const [salesRep, setSalesRep] = useState<string | null>(null);
  const [requestedDate, setRequestedDate] = useState(todayInputValue());
  const [requestMethod, setRequestMethod] = useState<string | null>(null);
  const [sentDate, setSentDate] = useState('');
  const [note, setNote] = useState('');
  const [lines, setLines] = useState<EditableQuotationLine[]>([newQuotationLine()]);

  // 受注変換モーダル/パネル
  const [converting, setConverting] = useState<QuotationSummary | null>(null);
  const [shipToId, setShipToId] = useState('');
  const [orderDate, setOrderDate] = useState(todayInputValue());

  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);

  const quotationsQuery = useQuery({
    queryKey: ['quotations', search, statusFilter],
    queryFn: () =>
      getQuotations({
        search: search.trim() || undefined,
        status: statusFilter || undefined,
      }),
  });
  const customersQuery = useQuery({ queryKey: ['customers'], queryFn: getCustomers });
  const productsQuery = useQuery({ queryKey: ['products'], queryFn: getProducts });
  const convertAddressesQuery = useQuery({
    queryKey: ['customer-addresses', converting?.customerId ?? ''],
    queryFn: () => getCustomerAddresses(converting!.customerId),
    enabled: Boolean(converting?.customerId),
  });

  useEffect(() => {
    if (!convertAddressesQuery.data) return;
    const addresses = convertAddressesQuery.data.items;
    const preferred = addresses.find((a) => a.isDefault) ?? addresses[0];
    setShipToId(preferred?.id ?? '');
  }, [convertAddressesQuery.data]);

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['quotations'] });
  };

  const resetForm = () => {
    setEditingId(null);
    setCustomerId('');
    setSalesRep(null);
    setRequestedDate(todayInputValue());
    setRequestMethod(null);
    setSentDate('');
    setNote('');
    setLines([newQuotationLine()]);
  };

  const startEdit = async (summary: QuotationSummary) => {
    setMessage(null);
    setError(null);
    try {
      const detail = await getQuotation(summary.id);
      setEditingId(detail.id);
      setCustomerId(detail.customerId);
      setSalesRep(detail.salesRep);
      setRequestedDate(detail.requestedDate ?? '');
      setRequestMethod(detail.requestMethod);
      setSentDate(detail.sentDate ?? '');
      setNote(detail.note ?? '');
      setLines(
        detail.lines.map((l) => ({
          key: l.id,
          productId: l.productId,
          quantity: l.quantity,
          orderUnit: l.orderUnit,
          pieceQty: l.pieceQty !== null ? String(l.pieceQty) : '',
          unitPrice: l.unitPrice !== null ? String(l.unitPrice) : '',
          lineNote: l.lineNote ?? '',
        })),
      );
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (caught) {
      setError(caught);
    }
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
      const validLines = lines.filter((l) => l.productId);
      if (validLines.length === 0) {
        throw new Error('見積明細を1件以上入力してください');
      }
      const payloadLines: CreateQuotationLinePayload[] = validLines.map((l) => ({
        productId: l.productId,
        quantity: l.quantity,
        orderUnit: l.orderUnit,
        pieceQty: l.pieceQty.trim() !== '' ? Number(l.pieceQty) : null,
        unitPrice: l.unitPrice.trim() !== '' ? Number(l.unitPrice) : null,
        lineNote: l.lineNote || null,
      }));
      if (editingId) {
        return updateQuotation(editingId, {
          salesRep,
          requestedDate: requestedDate || null,
          requestMethod,
          sentDate: sentDate || null,
          note: note || null,
          lines: payloadLines,
        });
      }
      if (!customerId) {
        throw new Error('顧客を選択してください');
      }
      return createQuotation({
        customerId,
        salesRep,
        requestedDate: requestedDate || null,
        requestMethod,
        sentDate: sentDate || null,
        note: note || null,
        lines: payloadLines,
      });
    },
    onSuccess: (q) => {
      setMessage(editingId ? `見積 ${q.quotationNo} を更新しました` : '追加しました');
      setError(null);
      resetForm();
      invalidate();
    },
    onError: (caught) => setError(caught),
  });

  const convertMutation = useMutation({
    mutationFn: () => {
      if (!converting) throw new Error('見積が選択されていません');
      if (!shipToId) throw new Error('配送先を選択してください');
      return convertQuotationToOrder(converting.id, {
        shipToId,
        orderDate: orderDate || undefined,
      });
    },
    onSuccess: (order) => {
      invalidate();
      navigate(`/orders/${order.id}`);
    },
    onError: (caught) => setError(caught),
  });

  const products = productsQuery.data?.items ?? [];

  return (
    <main className="page">
      <PageHeader
        eyebrow="QUOTATIONS"
        title="見積管理"
        description="見積の作成・送付管理を行い、注文が決まった見積を受注へ変換します。"
        showDate={false}
      />

      {message ? <SuccessAlert message={message} onDismiss={() => setMessage(null)} /> : null}
      {error ? <ErrorAlert error={error} /> : null}

      <section className="card card-pad">
        <div className="inline" style={{ justifyContent: 'space-between', marginBottom: 12 }}>
          <h2 className="section-title" style={{ marginBottom: 0 }}>
            {editingId ? '見積を編集' : '新規見積を作成'}
          </h2>
          {editingId ? (
            <button type="button" className="btn btn-secondary btn-sm" onClick={resetForm}>
              新規作成に戻る
            </button>
          ) : null}
        </div>
        <div className="form-grid">
          <div className="field">
            <label className="required" htmlFor="qCustomer">
              顧客
            </label>
            <select
              id="qCustomer"
              value={customerId}
              disabled={Boolean(editingId)}
              onChange={(event) => setCustomerId(event.target.value)}
            >
              <option value="">選択してください</option>
              {(customersQuery.data?.items ?? []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.customerCode}：{c.clinicName}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label>営業担当</label>
            <OptionSelect listKey="sales_rep" value={salesRep} onChange={setSalesRep} />
          </div>
          <div className="field">
            <label htmlFor="qReqDate">見積依頼日</label>
            <input
              id="qReqDate"
              type="date"
              value={requestedDate}
              onChange={(event) => setRequestedDate(event.target.value)}
            />
          </div>
          <div className="field">
            <label>見積方法</label>
            <OptionSelect
              listKey="order_channel"
              value={requestMethod}
              onChange={setRequestMethod}
            />
          </div>
          <div className="field">
            <label htmlFor="qSentDate">見積送付日</label>
            <input
              id="qSentDate"
              type="date"
              value={sentDate}
              onChange={(event) => setSentDate(event.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="qNote">備考</label>
            <input
              id="qNote"
              type="text"
              value={note}
              onChange={(event) => setNote(event.target.value)}
            />
          </div>
        </div>

        <div className="inline" style={{ justifyContent: 'space-between', margin: '18px 0 10px' }}>
          <h3 style={{ fontSize: 16, fontWeight: 700, margin: 0 }}>見積明細</h3>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => setLines((prev) => [...prev, newQuotationLine()])}
          >
            ＋ 明細を追加
          </button>
        </div>

        {lines.map((line, index) => (
          <div className="line-editor" key={line.key}>
            <div className="line-editor-header">
              <span className="line-editor-title">明細 {index + 1}</span>
              {lines.length > 1 ? (
                <button
                  type="button"
                  className="btn btn-danger btn-sm"
                  onClick={() => setLines((prev) => prev.filter((l) => l.key !== line.key))}
                >
                  削除
                </button>
              ) : null}
            </div>
            <div className="form-grid three">
              <div className="field span-2">
                <label className="required">製品</label>
                <select
                  value={line.productId}
                  onChange={(event) =>
                    setLines((prev) =>
                      prev.map((l) =>
                        l.key === line.key ? { ...l, productId: event.target.value } : l,
                      ),
                    )
                  }
                >
                  <option value="">選択してください</option>
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.productCode}：{p.productName}（{p.modelNo}）
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label className="required">数量</label>
                <input
                  type="number"
                  min={1}
                  step={1}
                  value={line.quantity}
                  onChange={(event) =>
                    setLines((prev) =>
                      prev.map((l) =>
                        l.key === line.key ? { ...l, quantity: Number(event.target.value) } : l,
                      ),
                    )
                  }
                />
              </div>
              <div className="field">
                <label>単位</label>
                <OptionSelect
                  listKey="order_unit"
                  value={line.orderUnit}
                  onChange={(val) =>
                    setLines((prev) =>
                      prev.map((l) => (l.key === line.key ? { ...l, orderUnit: val } : l)),
                    )
                  }
                />
              </div>
              <div className="field">
                <label>本数（空なら自動）</label>
                <input
                  type="number"
                  min={0}
                  step={1}
                  value={line.pieceQty}
                  onChange={(event) =>
                    setLines((prev) =>
                      prev.map((l) =>
                        l.key === line.key ? { ...l, pieceQty: event.target.value } : l,
                      ),
                    )
                  }
                />
              </div>
              <div className="field">
                <label>提示単価（任意）</label>
                <input
                  type="number"
                  min={0}
                  value={line.unitPrice}
                  onChange={(event) =>
                    setLines((prev) =>
                      prev.map((l) =>
                        l.key === line.key ? { ...l, unitPrice: event.target.value } : l,
                      ),
                    )
                  }
                />
              </div>
              <div className="field span-2">
                <label>明細備考</label>
                <input
                  type="text"
                  value={line.lineNote}
                  onChange={(event) =>
                    setLines((prev) =>
                      prev.map((l) =>
                        l.key === line.key ? { ...l, lineNote: event.target.value } : l,
                      ),
                    )
                  }
                />
              </div>
            </div>
          </div>
        ))}

        <div className="inline" style={{ justifyContent: 'flex-end', marginTop: 16 }}>
          <button
            type="button"
            className="btn btn-primary"
            disabled={saveMutation.isPending}
            onClick={() => {
              setMessage(null);
              setError(null);
              saveMutation.mutate();
            }}
          >
            {saveMutation.isPending ? '保存中…' : editingId ? '見積を更新' : '見積を登録'}
          </button>
        </div>
      </section>

      {converting ? (
        <section className="card card-pad" style={{ borderTop: '4px solid var(--accent-button)' }}>
          <div className="inline" style={{ justifyContent: 'space-between', marginBottom: 12 }}>
            <h2 className="section-title" style={{ marginBottom: 0 }}>
              見積 {converting.quotationNo} を受注に変換
            </h2>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setConverting(null)}
            >
              キャンセル
            </button>
          </div>
          <div className="form-grid">
            <div className="field span-2">
              <label className="required" htmlFor="convertShipTo">
                配送先
              </label>
              <select
                id="convertShipTo"
                value={shipToId}
                onChange={(event) => setShipToId(event.target.value)}
                disabled={convertAddressesQuery.isLoading}
              >
                <option value="">選択してください</option>
                {(convertAddressesQuery.data?.items ?? []).map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.shipToName}（{a.postalCode} {a.address}）
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="convertOrderDate">注文日</label>
              <input
                id="convertOrderDate"
                type="date"
                value={orderDate}
                onChange={(event) => setOrderDate(event.target.value)}
              />
            </div>
          </div>
          <div className="inline" style={{ justifyContent: 'flex-end', marginTop: 16 }}>
            <button
              type="button"
              className="btn btn-primary"
              disabled={convertMutation.isPending || !shipToId}
              onClick={() => convertMutation.mutate()}
            >
              {convertMutation.isPending ? '変換中…' : '受注を作成する'}
            </button>
          </div>
        </section>
      ) : null}

      <section className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">見積一覧</h2>
            <p className="card-subtitle">送付状況と受注への変換を管理します</p>
          </div>
          <div className="inline" style={{ gap: 10 }}>
            <input
              type="text"
              placeholder="見積番号・顧客・営業担当で検索"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              style={{ padding: '6px 10px', borderRadius: 8, border: '1px solid #cbd6e2' }}
            />
            <select
              aria-label="状態"
              value={statusFilter}
              onChange={(event) =>
                setStatusFilter(event.target.value as '' | '未送付' | '送付済' | '受注済')
              }
              style={{ padding: '6px 10px', borderRadius: 8, border: '1px solid #cbd6e2' }}
            >
              <option value="">すべての状態</option>
              <option value="未送付">未送付</option>
              <option value="送付済">送付済</option>
              <option value="受注済">受注済</option>
            </select>
          </div>
        </div>
        {quotationsQuery.isLoading ? <LoadingState /> : null}
        {quotationsQuery.isError ? (
          <div className="card-pad">
            <ErrorAlert error={quotationsQuery.error} />
          </div>
        ) : null}
        {quotationsQuery.data ? (
          quotationsQuery.data.items.length === 0 ? (
            <div className="empty-state">見積はまだありません</div>
          ) : (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>見積番号</th>
                    <th>顧客</th>
                    <th>営業担当</th>
                    <th>見積依頼日</th>
                    <th>見積送付日</th>
                    <th>状態</th>
                    <th className="align-right">明細数</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {quotationsQuery.data.items.map((q) => (
                    <tr key={q.id}>
                      <td className="mono">{q.quotationNo}</td>
                      <td>{q.customerName}</td>
                      <td>{q.salesRep ?? '—'}</td>
                      <td className="nowrap">{formatDate(q.requestedDate)}</td>
                      <td className="nowrap">{formatDate(q.sentDate)}</td>
                      <td>
                        <StatusPill status={q.status} />
                      </td>
                      <td className="align-right">{formatNumber(q.lineCount)}</td>
                      <td className="align-right nowrap">
                        <div className="inline" style={{ gap: 6, justifyContent: 'flex-end' }}>
                          {q.salesOrderId ? (
                            <Link
                              to={`/orders/${q.salesOrderId}`}
                              className="btn btn-secondary btn-sm"
                            >
                              受注 {q.salesOrderNo ?? ''} ↗
                            </Link>
                          ) : (
                            <>
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                onClick={() => void startEdit(q)}
                              >
                                編集
                              </button>
                              <button
                                type="button"
                                className="btn btn-primary btn-sm"
                                onClick={() => {
                                  setConverting(q);
                                  setError(null);
                                }}
                              >
                                受注にする
                              </button>
                            </>
                          )}
                        </div>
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
