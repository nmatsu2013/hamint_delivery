import { useEffect, useRef, useState } from 'react';
import { searchCustomers, searchOrderProducts } from '../../master/api/masterApi';
import type { Customer, OrderProduct } from '../../../types/api';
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
  const clinicRef = useRef<HTMLInputElement>(null);
  const [clinicKeyword, setClinicKeyword] = useState(customerName ?? '');
  const [productKeyword, setProductKeyword] = useState('');
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [selectedCustomer, setSelectedCustomer] = useState<{ id: string; name: string } | null>(
    customerId ? { id: customerId, name: customerName ?? '選択中の顧客' } : null,
  );
  const [products, setProducts] = useState<OrderProduct[]>([]);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState('');
  const [refreshToken, setRefreshToken] = useState(0);

  useEffect(() => {
    if (!open) return;
    setClinicKeyword(customerName ?? '');
    setProductKeyword('');
    setSelectedCustomer(customerId ? { id: customerId, name: customerName ?? '選択中の顧客' } : null);
    setProducts([]);
    setTotal(0);
    setOffset(0);
    setError('');
    window.setTimeout(() => clinicRef.current?.focus(), 0);
  }, [open, customerId, customerName]);

  useEffect(() => {
    if (!open) return;
    const handler = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [open, onClose]);

  // クリニック名の部分一致検索（300msデバウンス）
  useEffect(() => {
    if (!open) return;
    const keyword = clinicKeyword.trim();
    if (!keyword) {
      setCustomers([]);
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      searchCustomers(keyword, 20, controller.signal)
        .then((result) => setCustomers(result.items))
        .catch((caught) => {
          if ((caught as Error).name !== 'AbortError') setError('クリニックの検索に失敗しました');
        });
    }, 300);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [open, clinicKeyword]);

  // 製品検索（選択済み顧客がある場合のみ）
  useEffect(() => {
    if (!open || !selectedCustomer) return;
    const controller = new AbortController();
    setSearching(true);
    setError('');
    searchOrderProducts(
      {
        customerId: selectedCustomer.id,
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
  }, [open, selectedCustomer, productKeyword, date, offset, refreshToken]);

  if (!open) return null;

  const chooseCustomer = (customer: Customer) => {
    setSelectedCustomer({ id: customer.id, name: customer.clinicName });
    setCustomers([]);
    setClinicKeyword(customer.clinicName);
    setOffset(0);
    setProducts([]);
    setRefreshToken((value) => value + 1);
  };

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
              <span>クリニック名</span>
              <input
                ref={clinicRef}
                value={clinicKeyword}
                onChange={(event) => setClinicKeyword(event.target.value)}
                onKeyDown={(event) => { if (event.key === 'Enter') runSearch(); }}
                placeholder="正式名・カナ・英語名・別名で部分一致"
              />
            </label>
            <label className="field">
              <span>製品名</span>
              <input
                value={productKeyword}
                onChange={(event) => setProductKeyword(event.target.value)}
                onKeyDown={(event) => { if (event.key === 'Enter') runSearch(); }}
                placeholder="製品コード・製品名・型番・規格"
                disabled={!selectedCustomer}
              />
            </label>
            <button
              type="button"
              className="btn product-search-submit"
              onClick={runSearch}
              disabled={!selectedCustomer || searching}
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
            選択中：{selectedCustomer ? selectedCustomer.name : 'クリニックを選択してください'}
            {!selectedCustomer ? '（顧客IDが確定するまで製品結果は表示しません）' : ''}
          </p>

          {customers.length > 0 ? (
            <div className="product-search-customers">
              {customers.map((customer) => (
                <button key={customer.id} type="button" className="product-search-customer" onClick={() => chooseCustomer(customer)}>
                  <strong>{customer.clinicName}</strong>
                  <span>{customer.customerCode}</span>
                </button>
              ))}
            </div>
          ) : null}

          {error ? <ErrorToast error={error} onDismiss={() => setError('')} /> : null}

          {selectedCustomer ? (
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
                            onClick={() => onSelect({ customer: selectedCustomer, product })}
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

          {selectedCustomer && products.length < total ? (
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
