import { useEffect, useRef, useState } from 'react';
import { searchOrderProducts } from '../../master/api/masterApi';
import type { OrderProduct } from '../../../types/api';
import { ErrorToast } from '../../../components/elements/StateViews';

export interface ProductSelection {
  customer: { id: string; name: string };
  product: OrderProduct;
}

interface Props {
  open: boolean;
  customerId: string;
  customerName?: string;
  date?: string;
  onClose: () => void;
  onSelect: (selection: ProductSelection) => void;
}

export function ProductSearchDialog({ open, customerId, customerName, date, onClose, onSelect }: Props) {
  const productRef = useRef<HTMLInputElement>(null);
  const [productKeyword, setProductKeyword] = useState('');
  const [products, setProducts] = useState<OrderProduct[]>([]);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState('');
  const [refreshToken, setRefreshToken] = useState(0);

  useEffect(() => {
    if (!open) return;
    setProductKeyword('');
    setProducts([]);
    setTotal(0);
    setOffset(0);
    setError('');
    window.setTimeout(() => productRef.current?.focus(), 0);
  }, [open, customerId, customerName]);

  useEffect(() => {
    if (!open) return;
    const handler = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [open, onClose]);

  // 受注で選択済みの顧客は変更せず、製品だけを検索する。
  useEffect(() => {
    if (!open || !customerId) return;
    const controller = new AbortController();
    setSearching(true);
    setError('');
    searchOrderProducts(
      {
        customerId,
        productName: productKeyword.trim() || undefined,
        date,
        limit: 50,
        offset,
      },
      controller.signal,
    )
      .then((result) => {
        setProducts((current) => (offset === 0 ? result.items : [...current, ...result.items]));
        setTotal(result.total);
      })
      .catch((caught) => {
        if ((caught as Error).name !== 'AbortError') setError('製品の検索に失敗しました');
      })
      .finally(() => setSearching(false));
    return () => controller.abort();
  }, [open, customerId, productKeyword, date, offset, refreshToken]);

  if (!open) return null;

  const runSearch = () => {
    setOffset(0);
    setRefreshToken((value) => value + 1);
  };

  return (
    <div className="app-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div className="app-modal app-modal-wide product-search-dialog" role="dialog" aria-modal="true" aria-labelledby="product-search-title">
        <div className="app-modal-header">
          <h2 id="product-search-title">製品検索</h2>
          <button type="button" className="app-modal-close" onClick={onClose} aria-label="閉じる">×</button>
        </div>
        <div className="product-search-body">
          <div className="product-search-fields">
            <label className="field">
              <span>製品名</span>
              <input
                ref={productRef}
                value={productKeyword}
                onChange={(event) => setProductKeyword(event.target.value)}
                onKeyDown={(event) => { if (event.key === 'Enter') runSearch(); }}
                placeholder="製品コード・製品名・型番・規格"
                disabled={!customerId}
              />
            </label>
            <button
              type="button"
              className="btn product-search-submit"
              onClick={runSearch}
              disabled={!customerId || searching}
              aria-busy={searching}
            >
              {searching ? (
                <>
                  <span className="product-search-spinner" aria-hidden="true" />
                  検索中
                </>
              ) : '検索'}
            </button>
          </div>
          <p className="field-hint">
            対象顧客：{customerName ?? '受注で選択中の顧客'}
          </p>

          {error ? <ErrorToast error={error} onDismiss={() => setError('')} /> : null}

          {customerId ? (
            <div className="table-wrap">
              {searching && products.length === 0 ? <div className="loading-state">検索中…</div> : null}
              {!searching && products.length === 0 ? <div className="empty-state">該当する製品がありません</div> : null}
              {products.length > 0 ? (
                <table className="data-table product-search-table">
                  <thead>
                    <tr>
                      <th>種別</th><th>製品コード</th><th>製品名</th><th>型番</th><th>規格</th>
                      <th>単位</th><th>入数</th><th className="align-right">適用単価</th>
                      <th>年間割引</th><th />
                    </tr>
                  </thead>
                  <tbody>
                    {products.map((product) => (
                      <tr key={product.productId}>
                        <td>{product.orderLineType === 'shipping' ? '送料' : product.orderLineType === 'discount' ? '値引き' : '製品'}</td>
                        <td className="mono">{product.productCode}</td>
                        <td><strong>{product.productName}</strong></td>
                        <td>{product.modelNo}</td>
                        <td>{product.specNote ?? '—'}</td>
                        <td>{product.unit}</td>
                        <td className="align-right">{product.packQty}</td>
                        <td className="align-right amount">
                          {product.unitPrice !== null ? `${product.unitPrice.toLocaleString('ja-JP')}円` : '—'}
                        </td>
                        <td>{discountLabel(product)}</td>
                        <td>
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            disabled={!product.selectable}
                            onClick={() => onSelect({ customer: { id: customerId, name: customerName ?? '' }, product })}
                          >
                            {product.selectable ? '選択' : '選択不可'}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : null}
            </div>
          ) : null}

          {customerId && products.length < total ? (
            <div className="inline" style={{ justifyContent: 'center', marginTop: 12 }}>
              <button type="button" className="btn btn-secondary btn-sm" disabled={searching} onClick={() => setOffset(products.length)}>
                {searching ? '読み込み中…' : `さらに表示（${products.length}/${total}）`}
              </button>
            </div>
          ) : null}
        </div>
        <div className="app-modal-actions">
          <button type="button" className="btn btn-secondary" onClick={onClose}>キャンセル</button>
        </div>
      </div>
    </div>
  );
}

function discountLabel(product: OrderProduct): string {
  if (!product.selectable) return '有効な価格がありません';
  if (product.priceSource === 'customer_price') return '個別単価優先';
  if (product.priceSource === 'discount_rate') {
    return `年間割引 ${product.discountRate ?? 0}%（製品新価格 ${product.listUnitPrice?.toLocaleString('ja-JP') ?? '—'}円）`;
  }
  if (product.priceSource === 'product_new_price') return '製品新価格';
  if (product.priceSource === 'standard') return '標準単価';
  if (product.priceSource === 'adjustment') {
    return product.orderLineType === 'discount' ? '値引き（変更可）' : '送料（変更可）';
  }
  return '—';
}
