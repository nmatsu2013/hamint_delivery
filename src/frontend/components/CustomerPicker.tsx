import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../lib/apiClient';
import type { Customer } from '../types/api';

function normalizeSearch(value: string): string {
  return value
    .normalize('NFKC')
    .toLocaleLowerCase('ja')
    .replace(/[ぁ-ゖ]/g, (character) => String.fromCharCode(character.charCodeAt(0) + 0x60))
    .replace(/[\s\-‐‑‒–—―ー・･()（）［］\[\]]/g, '');
}

export function CustomerPicker({ value, onChange, emptyLabel = '顧客を選択してください', compact = false, allowClear = false }: {
  value: string;
  onChange: (id: string, customer?: Customer) => void;
  emptyLabel?: string;
  compact?: boolean;
  allowClear?: boolean;
}) {
  const [items, setItems] = useState<Customer[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const triggerRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    let active = true;
    void api.get<{ items: Customer[] }>('/customers')
      .then((result) => { if (active) setItems(result.items); })
      .catch(() => { if (active) setFailed(true); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpen(false); };
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [open]);

  const selected = items.find((customer) => customer.id === value);
  const results = useMemo(() => {
    const keyword = normalizeSearch(query.trim());
    return [...items]
      .filter((customer) => !keyword || [customer.clinicName, customer.clinicNameKana, customer.customerCode]
        .some((candidate) => normalizeSearch(String(candidate ?? '')).startsWith(keyword)))
      .sort((left, right) => left.clinicName.localeCompare(right.clinicName, 'ja'));
  }, [items, query]);

  const close = () => {
    setOpen(false);
    window.setTimeout(() => triggerRef.current?.focus(), 0);
  };

  const choose = (customer: Customer) => {
    onChange(customer.id, customer);
    close();
  };

  return (
    <>
      <div className={`customer-picker-control${compact ? ' is-compact' : ''}`}>
        <input
          id="customer"
          type="text"
          readOnly
          aria-readonly="true"
          value={selected ? `${selected.clinicName}（${selected.customerSymbol ?? selected.customerCode}）` : ''}
          placeholder={loading ? '顧客を読み込み中…' : failed ? '顧客を読み込めませんでした' : emptyLabel}
        />
        <button
          ref={triggerRef}
          type="button"
          className="btn btn-secondary customer-picker-trigger"
          disabled={loading || failed}
          onClick={() => { setQuery(''); setOpen(true); }}
        >
          顧客検索
        </button>
      </div>

      {open ? (
        <div className="app-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) close(); }}>
          <section className="app-modal app-modal-wide customer-search-dialog" role="dialog" aria-modal="true" aria-labelledby="customer-search-title">
            <div className="app-modal-header">
              <div>
                <h2 id="customer-search-title">顧客検索</h2>
                <p>顧客名または顧客コードの先頭から入力してください。</p>
              </div>
              <button type="button" className="app-modal-close" onClick={close} aria-label="閉じる">×</button>
            </div>
            <div className="customer-search-dialog-body">
              <label className="field customer-search-query">
                <span>顧客名・顧客コード</span>
                <input type="search" autoFocus value={query} placeholder="例：ルラ、C001" onChange={(event) => setQuery(event.target.value)} />
              </label>
              <div className="customer-search-result-heading"><strong>検索結果</strong><span>{results.length}件</span></div>
              <div className="table-wrap customer-search-results">
                <table className="data-table">
                  <thead><tr><th>顧客コード</th><th>顧客名</th><th>所在地</th><th aria-label="操作" /></tr></thead>
                  <tbody>
                    {results.slice(0, 100).map((customer) => (
                      <tr key={customer.id} className={customer.id === value ? 'is-selected' : ''}>
                        <td className="mono">{customer.customerSymbol ?? customer.customerCode}</td>
                        <td><strong>{customer.clinicName}</strong></td>
                        <td>〒{customer.postalCode} {customer.address}</td>
                        <td className="align-right"><button type="button" className="btn btn-primary btn-sm" onClick={() => choose(customer)}>選択</button></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {results.length === 0 ? <p className="customer-search-empty">一致する顧客がありません。</p> : null}
              </div>
              {results.length > 100 ? <p className="field-hint">100件まで表示しています。検索文字を追加して絞り込んでください。</p> : null}
            </div>
            <div className="app-modal-actions">
              {allowClear && value ? <button type="button" className="btn btn-secondary" onClick={() => { onChange('', undefined); close(); }}>選択解除</button> : null}
              <button type="button" className="btn btn-secondary" onClick={close}>キャンセル</button>
            </div>
          </section>
        </div>
      ) : null}
    </>
  );
}
