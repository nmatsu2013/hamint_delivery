import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import { PageHeader } from '../components/elements/PageHeader';
import { CustomerPicker } from '../components/CustomerPicker';
import { OptionSelect } from '../components/elements/OptionSelect';
import { ErrorAlert, LoadingState } from '../components/elements/StateViews';
import { getCustomerAddresses, getProducts, resolvePrice } from '../features/master/api/masterApi';
import { createSalesOrder } from '../features/salesOrders/api/salesOrdersApi';
import { useAiOrderHandoffStore } from '../features/aiOrder/store/aiOrderStore';
import type { AiOrderLineDraft } from '../../shared/ai-order.types';
import { formatCurrency, todayInputValue } from '../lib/format';

interface EditableLine {
  key: string;
  productId: string;
  quantity: number;
  orderUnit: string | null;
  pieceQty: string;
  productNote: string;
  unitPrice: number | null;
  pricing: boolean;
}

function newLine(): EditableLine {
  return {
    key: crypto.randomUUID(),
    productId: '',
    quantity: 1,
    orderUnit: null,
    pieceQty: '',
    productNote: '',
    unitPrice: null,
    pricing: false,
  };
}

function lineFromDraft(line: AiOrderLineDraft): EditableLine {
  return {
    key: crypto.randomUUID(),
    productId: line.productId,
    quantity: line.quantity,
    orderUnit: line.orderUnit,
    pieceQty: line.pieceQty !== undefined && line.pieceQty !== null ? String(line.pieceQty) : '',
    productNote: line.productNote ?? '',
    unitPrice: line.unitPrice,
    pricing: false,
  };
}

export function CreateSalesOrderPage() {
  const navigate = useNavigate();
  const clearHandoff = useAiOrderHandoffStore((state) => state.clear);
  // AIパネルの下書きはZustandの一時storeから受け取り、URLには載せない。
  const handoffRef = useRef(useAiOrderHandoffStore.getState().draft);
  const handoffDraft = handoffRef.current;
  const [customerId, setCustomerId] = useState(handoffDraft?.customerId ?? '');
  const [shipToId, setShipToId] = useState(handoffDraft?.shipToId ?? '');
  const [requestedDate, setRequestedDate] = useState(
    handoffDraft?.requestedDate ?? todayInputValue(),
  );
  const [note, setNote] = useState(handoffDraft?.note ?? '');
  const [salesRep, setSalesRep] = useState<string | null>(handoffDraft?.salesRep ?? null);
  const [orderChannel, setOrderChannel] = useState<string | null>(
    handoffDraft?.orderChannel ?? null,
  );
  const [dealType, setDealType] = useState<string | null>(handoffDraft?.dealType ?? null);
  const [billingNote, setBillingNote] = useState(handoffDraft?.billingNote ?? '');
  const [lines, setLines] = useState<EditableLine[]>(
    handoffDraft?.lines.length ? handoffDraft.lines.map(lineFromDraft) : [newLine()],
  );
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    if (handoffDraft) {
      clearHandoff();
    }
  }, [clearHandoff, handoffDraft]);

  const productsQuery = useQuery({ queryKey: ['products'], queryFn: getProducts });
  const addressesQuery = useQuery({
    queryKey: ['customer-addresses', customerId],
    queryFn: () => getCustomerAddresses(customerId),
    enabled: Boolean(customerId),
  });

  useEffect(() => {
    if (!addressesQuery.data) return;
    const addresses = addressesQuery.data.items;
    // AI下書きの配送先が顧客の配送先に含まれる場合は、そのまま維持する
    if (handoffDraft && addresses.some((address) => address.id === handoffDraft.shipToId)) {
      setShipToId(handoffDraft.shipToId);
      return;
    }
    const preferred = addresses.find((address) => address.isDefault) ?? addresses[0];
    setShipToId(preferred?.id ?? '');
  }, [addressesQuery.data, handoffDraft]);

  const products = productsQuery.data?.items ?? [];
  const total = useMemo(
    () => lines.reduce((sum, line) => sum + line.quantity * (line.unitPrice ?? 0), 0),
    [lines],
  );

  const createMutation = useMutation({
    mutationFn: createSalesOrder,
    onSuccess: (order) => navigate(`/orders/${order.id}`),
    onError: (caught) => setError(caught),
  });

  const updateLine = (key: string, patch: Partial<EditableLine>) => {
    setLines((current) => current.map((line) => (line.key === key ? { ...line, ...patch } : line)));
  };

  const selectProduct = async (line: EditableLine, productId: string) => {
    updateLine(line.key, { productId, unitPrice: null, pricing: Boolean(productId && customerId) });
    if (!productId || !customerId) return;
    try {
      const result = await resolvePrice(customerId, productId);
      setLines((current) =>
        current.map((entry) =>
          entry.key === line.key && entry.productId === productId
            ? { ...entry, unitPrice: result.unitPrice, pricing: false }
            : entry,
        ),
      );
    } catch (caught) {
      setError(caught);
      updateLine(line.key, { pricing: false });
    }
  };

  const submit = () => {
    setError(null);
    if (!customerId || !shipToId) {
      setError(new Error('顧客と配送先を選択してください'));
      return;
    }
    if (!orderChannel) {
      setError(new Error('受注方法を選んでください'));
      return;
    }
    const payloadLines = lines.filter((line) => line.productId);
    if (payloadLines.length === 0) {
      setError(new Error('製品を1件以上選択してください'));
      return;
    }
    if (payloadLines.some((line) => !Number.isInteger(line.quantity) || line.quantity <= 0)) {
      setError(new Error('数量は1以上の整数で入力してください'));
      return;
    }
    createMutation.mutate({
      customerId,
      shipToId,
      requestedDate: requestedDate || undefined,
      note: note || undefined,
      salesRep,
      orderChannel,
      dealType,
      billingNote: billingNote || undefined,
      lines: payloadLines.map((line) => ({
        productId: line.productId,
        quantity: line.quantity,
        orderUnit: line.orderUnit,
        pieceQty: line.pieceQty.trim() !== '' ? Number(line.pieceQty) : undefined,
        productNote: line.productNote || undefined,
      })),
    });
  };

  return (
    <main className="page">
      <div className="inline" style={{ justifyContent: 'space-between' }}>
        <Link to="/orders" className="btn btn-secondary btn-sm">
          ← 受注一覧へ戻る
        </Link>
      </div>
      <PageHeader
        eyebrow="NEW SALES ORDER"
        title="新規受注登録"
        description="顧客と製品を選ぶと、顧客別単価 → 標準単価の順で単価が自動入力されます。"
        showDate={false}
      />

      {handoffDraft ? (
        <p className="field-hint">AIの下書きを読み込みました。内容を確認して登録してください。</p>
      ) : null}

      {error ? <ErrorAlert error={error} /> : null}
      {createMutation.isError ? <ErrorAlert error={createMutation.error} /> : null}
      {productsQuery.isLoading ? <LoadingState /> : null}
      {productsQuery.isError ? <ErrorAlert error={productsQuery.error} /> : null}

      <section className="card card-pad">
        <h2 className="section-title">受注情報</h2>
        <div className="form-grid">
          <div className="field">
            <label className="required" htmlFor="customer">
              顧客
            </label>
            <CustomerPicker
              value={customerId}
              onChange={(next) => {
                setCustomerId(next);
                setShipToId('');
              }}
            />
          </div>
          <div className="field">
            <label className="required" htmlFor="shipTo">
              配送先
            </label>
            <select
              id="shipTo"
              value={shipToId}
              onChange={(event) => setShipToId(event.target.value)}
              disabled={!customerId || addressesQuery.isLoading}
            >
              <option value="">
                {!customerId
                  ? '先に顧客を選択してください'
                  : addressesQuery.isLoading
                    ? '読み込み中…'
                    : '選択してください'}
              </option>
              {(addressesQuery.data?.items ?? []).map((address) => (
                <option key={address.id} value={address.id}>
                  {address.shipToName}（{address.postalCode} {address.address}）
                </option>
              ))}
            </select>
            <span className="field-hint">既定の配送先が初期選択されます。</span>
          </div>
          <div className="field">
            <label htmlFor="requestedDate">希望納期</label>
            <input
              id="requestedDate"
              type="date"
              value={requestedDate}
              onChange={(event) => setRequestedDate(event.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="salesRep">営業担当</label>
            <OptionSelect id="salesRep" listKey="sales_rep" value={salesRep} onChange={setSalesRep} />
          </div>
          <div className="field">
            <label className="required" htmlFor="orderChannel">受注方法</label>
            <OptionSelect
              id="orderChannel"
              listKey="order_channel"
              value={orderChannel}
              onChange={setOrderChannel}
            />
          </div>
          <div className="field">
            <label htmlFor="dealType">取引区分</label>
            <OptionSelect id="dealType" listKey="deal_type" value={dealType} onChange={setDealType} />
          </div>
          <div className="field">
            <label htmlFor="billingNote">請求・輸入関係の備考</label>
            <input
              id="billingNote"
              type="text"
              value={billingNote}
              onChange={(event) => setBillingNote(event.target.value)}
              placeholder="任意"
            />
          </div>
          <div className="field">
            <label htmlFor="note">備考</label>
            <input
              id="note"
              type="text"
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder="任意"
            />
          </div>
        </div>
      </section>

      <section className="card card-pad">
        <div className="inline" style={{ justifyContent: 'space-between', marginBottom: 16 }}>
          <h2 className="section-title" style={{ marginBottom: 0 }}>
            受注明細
          </h2>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => setLines((current) => [...current, newLine()])}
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
                  onClick={() => setLines((current) => current.filter((entry) => entry.key !== line.key))}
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
                  onChange={(event) => void selectProduct(line, event.target.value)}
                >
                  <option value="">選択してください</option>
                  {products.map((product) => (
                    <option key={product.id} value={product.id}>
                      {product.productCode}：{product.productName}（{product.modelNo}）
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
                    updateLine(line.key, { quantity: Number(event.target.value) })
                  }
                />
              </div>
              <div className="field">
                <label>単位</label>
                <OptionSelect
                  listKey="order_unit"
                  value={line.orderUnit}
                  onChange={(next) => updateLine(line.key, { orderUnit: next })}
                />
              </div>
              <div className="field">
                <label>本数（空なら自動計算）</label>
                <input
                  type="number"
                  min={0}
                  step={1}
                  value={line.pieceQty}
                  onChange={(event) => updateLine(line.key, { pieceQty: event.target.value })}
                  placeholder="数量 × 入数"
                />
              </div>
              <div className="field">
                <label>製品に関する備考</label>
                <input
                  type="text"
                  value={line.productNote}
                  onChange={(event) => updateLine(line.key, { productNote: event.target.value })}
                  placeholder="任意"
                />
              </div>
            </div>
            <div className="inline">
              <span className="subtle">確定単価（自動）</span>
              <span className="amount">
                {line.pricing
                  ? '取得中…'
                  : line.unitPrice !== null
                    ? formatCurrency(line.unitPrice, 'JPY')
                    : '—'}
              </span>
              <span className="subtle">金額</span>
              <span className="amount">
                {formatCurrency(line.quantity * (line.unitPrice ?? 0), 'JPY')}
              </span>
            </div>
          </div>
        ))}
      </section>

      <section className="card card-pad">
        <div className="inline" style={{ justifyContent: 'space-between' }}>
          <div>
            <div className="subtle">合計金額（税抜・目安）</div>
            <div className="kpi-value">
              {formatCurrency(total, 'JPY')}
            </div>
            <div className="field-hint">
              確定単価は保存時にサーバーで再解決され、受注明細に固定されます。
            </div>
          </div>
          <button
            type="button"
            className="btn btn-primary"
            disabled={createMutation.isPending}
            onClick={submit}
          >
            {createMutation.isPending ? '登録中…' : '受注を登録'}
          </button>
        </div>
      </section>
    </main>
  );
}
