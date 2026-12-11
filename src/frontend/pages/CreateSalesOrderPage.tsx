import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import { PageHeader } from '../components/elements/PageHeader';
import { CustomerPicker } from '../components/CustomerPicker';
import { OptionSelect } from '../components/elements/OptionSelect';
import { ErrorAlert, LoadingState } from '../components/elements/StateViews';
import { getCustomerAddresses, getCustomers, getProducts, resolvePrice } from '../features/master/api/masterApi';
import { createSalesOrder } from '../features/salesOrders/api/salesOrdersApi';
import { ProductSearchDialog, type ProductSelection } from '../features/salesOrders/components/ProductSearchDialog';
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
  adjustmentAmount: string;
  listUnitPrice: number | null;
  discountRate: number | null;
  priceSource: 'customer_price' | 'discount_rate' | 'product_new_price' | 'standard' | 'manual' | 'adjustment' | null;
  orderLineType: 'product' | 'shipping' | 'discount';
  packQty: number | null;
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
    adjustmentAmount: '',
    listUnitPrice: null,
    discountRate: null,
    priceSource: null,
    orderLineType: 'product',
    packQty: null,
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
    adjustmentAmount: '',
    listUnitPrice: null,
    discountRate: null,
    priceSource: null,
    orderLineType: 'product',
    packQty: null,
    pricing: false,
  };
}

function priceSourceLabel(line: EditableLine): string {
  if (line.pricing) return '価格を確認中…';
  if (line.priceSource === 'customer_price') return `顧客別単価 ${formatCurrency(line.unitPrice ?? 0, 'JPY')}`;
  if (line.priceSource === 'discount_rate') {
    return `年間数量割引 ${line.discountRate ?? 0}%適用（製品新価格 ${formatCurrency(line.listUnitPrice ?? 0, 'JPY')} → ${formatCurrency(line.unitPrice ?? 0, 'JPY')}）`;
  }
  if (line.priceSource === 'product_new_price') return `製品新価格 ${formatCurrency(line.unitPrice ?? 0, 'JPY')}`;
  if (line.priceSource === 'standard') return `標準単価 ${formatCurrency(line.unitPrice ?? 0, 'JPY')}`;
  if (line.priceSource === 'adjustment') return line.orderLineType === 'discount' ? '値引き（手動変更可）' : '送料（手動変更可）';
  if (line.priceSource === 'manual') return '手動設定';
  return '—';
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
  const [searchLineKey, setSearchLineKey] = useState<string | null>(null);
  const searchTriggerRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (handoffDraft) {
      clearHandoff();
    }
  }, [clearHandoff, handoffDraft]);

  const productsQuery = useQuery({ queryKey: ['products'], queryFn: getProducts });
  const customersQuery = useQuery({ queryKey: ['customers'], queryFn: getCustomers });
  const customerName = customersQuery.data?.items.find((customer) => customer.id === customerId)?.clinicName;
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

  const applyProduct = (
    line: EditableLine,
    product: {
      productId: string;
      unit: string;
      packQty: number;
      unitPrice: number | null;
      listUnitPrice: number | null;
      discountRate: number | null;
      priceSource: EditableLine['priceSource'];
      orderLineType: EditableLine['orderLineType'];
    },
  ) => {
    const autoPiece = String(line.quantity * (product.packQty || 1));
    const previousAuto = line.packQty ? String(line.quantity * line.packQty) : '';
    let pieceQty = line.pieceQty;
    if (line.pieceQty.trim() === '' || line.pieceQty === previousAuto) {
      pieceQty = autoPiece;
    } else if (!window.confirm('本数を入力済みです。数量 × 入数で上書きしますか？')) {
      pieceQty = line.pieceQty;
    } else {
      pieceQty = autoPiece;
    }
    updateLine(line.key, {
      productId: product.productId,
      orderUnit: product.unit,
      packQty: product.packQty,
      unitPrice: product.unitPrice,
      adjustmentAmount: product.orderLineType === 'product' || product.unitPrice === null
        ? ''
        : String(product.unitPrice),
      listUnitPrice: product.listUnitPrice,
      discountRate: product.discountRate,
      priceSource: product.priceSource,
      orderLineType: product.orderLineType,
      quantity: product.orderLineType === 'product' ? line.quantity : 1,
      pieceQty,
      pricing: false,
    });
  };

  const selectProduct = async (line: EditableLine, productId: string) => {
    if (!productId) {
      updateLine(line.key, {
        productId: '',
        orderUnit: null,
        unitPrice: null,
        adjustmentAmount: '',
        listUnitPrice: null,
        discountRate: null,
        priceSource: null,
        orderLineType: 'product',
        packQty: null,
        pricing: false,
      });
      return;
    }
    const product = products.find((entry) => entry.id === productId);
    if (product) {
      applyProduct(line, {
        productId,
        unit: product.unit,
        packQty: product.packQty,
        unitPrice: null,
        listUnitPrice: null,
        discountRate: null,
        priceSource: null,
        orderLineType: product.orderLineType ?? 'product',
      });
    } else {
      updateLine(line.key, { productId });
    }
    if (!customerId) return;
    updateLine(line.key, { pricing: true });
    try {
      const result = await resolvePrice(customerId, productId);
      setLines((current) =>
        current.map((entry) =>
          entry.key === line.key && entry.productId === productId
            ? {
                ...entry,
                unitPrice: result.unitPrice,
                listUnitPrice: result.listUnitPrice,
                discountRate: result.discountRate,
                priceSource: result.source,
                adjustmentAmount: result.source === 'adjustment' ? String(result.unitPrice) : entry.adjustmentAmount,
                pricing: false,
              }
            : entry,
        ),
      );
    } catch (caught) {
      setError(caught);
      updateLine(line.key, { pricing: false });
    }
  };

  const handleDialogSelect = (selection: ProductSelection) => {
    const line = lines.find((entry) => entry.key === searchLineKey);
    if (!line) return;
    if (selection.customer.id !== customerId) {
      setCustomerId(selection.customer.id);
      setShipToId('');
    }
    applyProduct(line, {
      productId: selection.product.productId,
      unit: selection.product.unit,
      packQty: selection.product.packQty,
      unitPrice: selection.product.unitPrice,
      listUnitPrice: selection.product.listUnitPrice,
      discountRate: selection.product.discountRate,
      priceSource: selection.product.priceSource,
      orderLineType: selection.product.orderLineType,
    });
    setSearchLineKey(null);
    window.setTimeout(() => searchTriggerRef.current?.focus(), 0);
  };

  const refreshPrices = async (nextCustomerId: string) => {
    const targets = lines.filter((line) => line.productId);
    if (targets.length === 0) return;
    setLines((current) => current.map((entry) => (entry.productId ? { ...entry, pricing: true } : entry)));
    await Promise.all(
      targets.map(async (line) => {
        try {
          const result = await resolvePrice(nextCustomerId, line.productId);
          setLines((current) =>
            current.map((entry) =>
              entry.key === line.key
                ? {
                    ...entry,
                    unitPrice: result.unitPrice,
                    listUnitPrice: result.listUnitPrice,
                    discountRate: result.discountRate,
                    priceSource: result.source,
                    adjustmentAmount: result.source === 'adjustment' ? String(result.unitPrice) : entry.adjustmentAmount,
                    pricing: false,
                  }
                : entry,
            ),
          );
        } catch {
          setLines((current) =>
            current.map((entry) => (entry.key === line.key ? { ...entry, pricing: false } : entry)),
          );
        }
      }),
    );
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
    const invalidAdjustment = payloadLines.find((line) => {
      if (line.orderLineType === 'product') return false;
      const amount = Number(line.adjustmentAmount.replace(/[,，]/g, '').trim());
      return !Number.isFinite(amount)
        || (line.orderLineType === 'discount' && amount > 0)
        || (line.orderLineType === 'shipping' && amount < 0);
    });
    if (invalidAdjustment) {
      setError(new Error(invalidAdjustment.orderLineType === 'discount'
        ? '値引きは -100 のように0円以下で入力してください'
        : '送料は0円以上で入力してください'));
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
        unitPrice: line.orderLineType === 'product'
          ? undefined
          : Number(line.adjustmentAmount.replace(/[,，]/g, '').trim()),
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
        description="製品・送料・値引きを同じ明細で登録できます。値引きはマイナス金額で入力します。"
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
                if (next) {
                  void refreshPrices(next);
                } else {
                  setLines((current) =>
                    current.map((line) => ({
                      ...line,
                      unitPrice: null,
                      listUnitPrice: null,
                      discountRate: null,
                      priceSource: null,
                      pricing: false,
                    })),
                  );
                }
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
          <div className="inline" style={{ gap: 8 }}>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={!customerId}
              title={customerId ? '顧客別価格を別タブで開きます' : '先に顧客を選択してください'}
              onClick={() => {
                if (customerId) {
                  window.open(`/master?table=customer_prices&customerId=${customerId}`, '_blank', 'noopener');
                }
              }}
            >
              顧客別価格を確認
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setLines((current) => [...current, newLine()])}
            >
              ＋ 明細を追加
            </button>
          </div>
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
                <div className="inline" style={{ gap: 8 }}>
                  <select
                    style={{ flex: 1 }}
                    value={line.productId}
                    onChange={(event) => void selectProduct(line, event.target.value)}
                  >
                    <option value="">選択してください</option>
                    {products.map((product) => (
                      <option key={product.id} value={product.id}>
                        {product.orderLineType === 'shipping' ? '[送料] ' : product.orderLineType === 'discount' ? '[値引き] ' : ''}
                        {product.productCode}：{product.productName}（{product.modelNo}）
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={(event) => {
                      searchTriggerRef.current = event.currentTarget;
                      setSearchLineKey(line.key);
                    }}
                  >
                    製品検索
                  </button>
                </div>
              </div>
              <div className="field">
                <label className="required">数量</label>
                <input
                  type="number"
                  min={1}
                  step={1}
                  value={line.quantity}
                  disabled={line.orderLineType !== 'product'}
                  onChange={(event) =>
                    updateLine(line.key, { quantity: Number(event.target.value) })
                  }
                />
              </div>
              {line.orderLineType !== 'product' ? (
                <div className="field">
                  <label className="required">金額（円）</label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={line.adjustmentAmount}
                    onChange={(event) => updateLine(line.key, {
                      adjustmentAmount: event.target.value,
                      unitPrice: Number.isFinite(Number(event.target.value.replace(/[,，]/g, '').trim()))
                        ? Number(event.target.value.replace(/[,，]/g, '').trim())
                        : null,
                      priceSource: 'adjustment',
                    })}
                    placeholder={line.orderLineType === 'discount' ? '例：-100' : '例：12000'}
                  />
                  <span className="field-hint">{line.orderLineType === 'discount' ? '値引きは -100 のように入力' : '送料は0円以上で入力'}</span>
                </div>
              ) : null}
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
            <div className="inline" style={{ flexWrap: 'wrap', gap: 12 }}>
              <span className="subtle">確定単価（自動）</span>
              <span className="amount">
                {line.pricing
                  ? '価格を確認中…'
                  : line.unitPrice !== null
                    ? formatCurrency(line.unitPrice, 'JPY')
                    : '—'}
              </span>
              <span className="subtle">{priceSourceLabel(line)}</span>
              {customerId ? (
                <a
                  className="subtle"
                  href={`/master?table=customer_discount_rates&customerId=${customerId}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  年間割引を確認
                </a>
              ) : null}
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

      <ProductSearchDialog
        open={searchLineKey !== null}
        customerId={customerId}
        customerName={customerName}
        date={(handoffDraft?.requestedDate ?? requestedDate) || undefined}
        onClose={() => {
          setSearchLineKey(null);
          window.setTimeout(() => searchTriggerRef.current?.focus(), 0);
        }}
        onSelect={handleDialogSelect}
      />
    </main>
  );
}
