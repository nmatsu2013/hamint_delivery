import { useEffect, useState } from 'react';
import { api } from '../lib/apiClient';
import type { Customer } from '../types/api';

export function CustomerPicker({
  value,
  onChange,
}: {
  value: string;
  onChange: (id: string, customer?: Customer) => void;
}) {
  const [items, setItems] = useState<Customer[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    void api
      .get<{ items: Customer[] }>('/customers')
      .then((result) => {
        if (active) setItems(result.items);
      })
      .catch(() => {
        if (active) setFailed(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <select
      id="customer"
      value={value}
      disabled={loading || failed}
      onChange={(event) => {
        const nextId = event.target.value;
        onChange(nextId, items.find((customer) => customer.id === nextId));
      }}
    >
      <option value="">
        {loading
          ? '顧客を読み込み中…'
          : failed
            ? '顧客を読み込めませんでした'
            : '顧客を選択してください'}
      </option>
      {items.map((customer) => (
        <option key={customer.id} value={customer.id}>
          {customer.clinicName}（{customer.customerSymbol ?? customer.customerCode}）
        </option>
      ))}
    </select>
  );
}
