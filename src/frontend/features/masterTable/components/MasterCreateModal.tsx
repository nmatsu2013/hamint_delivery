import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useQueries } from '@tanstack/react-query';
import { ErrorAlert } from '../../../components/elements/StateViews';
import { getMasterRows } from '../api/masterTableApi';
import type { MasterTableColumn, MasterTableRow, MasterTableSummary } from '../types/masterTable';
import { OPTION_LIST_KEY_LABELS } from '../utils/format';
import { CustomerPicker } from '../../../components/CustomerPicker';

interface Props {
  open: boolean;
  table: MasterTableSummary | null;
  columns: MasterTableColumn[];
  saving: boolean;
  error: unknown;
  fixedValues?: Record<string, unknown>;
  onClose: () => void;
  onSave: (values: Record<string, unknown>) => void;
}

const MULTILINE_COLUMNS = new Set(['address', 'note', 'spec_note', 'usage', 'regulatory_info', 'storage_condition']);
const SELECT_OPTIONS: Record<string, Array<{ value: string; label: string }>> = {
  alias_kind: [
    { value: 'ja', label: '正式な日本語名' },
    { value: 'kana', label: 'カナ表記' },
    { value: 'en', label: '正式な英語名' },
    { value: 'variant', label: '略称、旧名称、表記ゆれなど上記以外の別名' },
    { value: 'transfer', label: '振込名義' },
  ],
  list_key: [
    'progress', 'presence', 'region', 'sales_rep', 'necessity', 'deal_type',
    'order_unit', 'order_channel', 'invoice_send_method', 'carrier', 'mhlw_status',
    'customs_status', 'note_tag',
  ].map((value) => ({ value, label: `${value}（${OPTION_LIST_KEY_LABELS[value] ?? value}）` })),
  calculation_method: [
    { value: 'fixed', label: '定額' },
    { value: 'rate', label: '率' },
    { value: 'actual', label: '実費' },
  ],
  currency: ['JPY', 'KRW', 'USD', 'EUR'].map((value) => ({ value, label: value })),
  rank: ['G', 'F', 'E', 'D', 'C', 'B', 'A'].map((value) => ({ value, label: `${value}ランク` })),
};
const EMPTY_FIXED_VALUES: Record<string, unknown> = {};

export function MasterCreateModal({ open, table, columns, saving, error, fixedValues = EMPTY_FIXED_VALUES, onClose, onSave }: Props) {
  const fixedNames = useMemo(() => new Set(Object.keys(fixedValues)), [fixedValues]);
  const editableColumns = useMemo(
    () => columns.filter((column) => column.editable && !fixedNames.has(column.name)),
    [columns, fixedNames],
  );
  const targets = useMemo(
    () => [...new Set(editableColumns
      .filter((column) => !(table?.name === 'annual_quantity_discount_settings' && column.name === 'customer_id'))
      .map((column) => column.foreignKeyTarget).filter((value): value is string => Boolean(value)))],
    [editableColumns, table?.name],
  );
  const referenceQueries = useQueries({
    queries: targets.map((target) => ({
      queryKey: ['master-create-options', target],
      queryFn: async () => {
        const first = await getMasterRows(target, { limit: 100, offset: 0, isActive: true });
        const pages = [first];
        for (let offset = 100; offset < first.total; offset += 100) {
          pages.push(await getMasterRows(target, { limit: 100, offset, isActive: true }));
        }
        return { ...first, items: pages.flatMap((page) => page.items) };
      },
      enabled: open,
      staleTime: 60_000,
    })),
  });
  const references = useMemo(() => {
    const result: Record<string, MasterTableRow[]> = {};
    targets.forEach((target, index) => { result[target] = referenceQueries[index]?.data?.items ?? []; });
    return result;
  }, [targets, referenceQueries]);
  const [values, setValues] = useState<Record<string, unknown>>({});

  useEffect(() => {
    if (!open || !table) return;
    const initial: Record<string, unknown> = { ...fixedValues };
    for (const column of editableColumns) {
      if (column.dataType === 'boolean') initial[column.name] = column.name === 'is_active' || column.name === 'is_lot_managed' || column.name === 'is_expiry_managed';
      else if (column.name === 'alias_kind') initial[column.name] = 'variant';
      else if (column.name === 'sort_order') initial[column.name] = 10;
      else if (column.name === 'calculation_method') initial[column.name] = 'actual';
      else if (column.name === 'currency') initial[column.name] = table.name === 'supplier_prices' ? 'KRW' : 'JPY';
      else initial[column.name] = '';
    }
    setValues(initial);
  }, [open, table, editableColumns, fixedValues]);

  if (!open || !table) return null;
  const submit = (event: FormEvent) => { event.preventDefault(); onSave(values); };

  return (
    <div className="app-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) onClose(); }}>
      <form className="app-modal app-modal-wide master-create-modal" role="dialog" aria-modal="true" onSubmit={submit}>
        <div className="app-modal-header">
          <div><h2>{table.label}を新規追加</h2><p>{table.description}</p></div>
          <button type="button" className="app-modal-close" disabled={saving} onClick={onClose} aria-label="閉じる">×</button>
        </div>
        <div className="master-create-grid">
          {editableColumns.map((column) => (
            <CreateField
              key={column.name}
              column={column}
              value={values[column.name]}
              references={(column.foreignKeyTarget ? references[column.foreignKeyTarget] ?? [] : [])
                .filter((row) => table.name !== 'annual_quantity_discount_settings'
                  || column.name !== 'product_id'
                  || row.values.annual_discount_eligible === true)}
              annualDiscountMode={table.name === 'annual_quantity_discount_settings'}
              disabled={saving}
              onChange={(value) => setValues((current) => ({ ...current, [column.name]: value }))}
            />
          ))}
        </div>
        {error ? <ErrorAlert error={error} /> : null}
        <div className="app-modal-actions">
          <button type="button" className="btn btn-secondary" disabled={saving} onClick={onClose}>キャンセル</button>
          <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? '登録中…' : '新規追加'}</button>
        </div>
      </form>
    </div>
  );
}

function CreateField({ column, value, references, disabled, annualDiscountMode, onChange }: {
  column: MasterTableColumn;
  value: unknown;
  references: MasterTableRow[];
  disabled: boolean;
  annualDiscountMode: boolean;
  onChange: (value: unknown) => void;
}) {
  const id = `master-create-${column.name}`;
  if (annualDiscountMode && column.name === 'customer_id') return (
    <div className="master-create-field master-create-customer">
      <span>対象の顧客<b>必須</b></span>
      <CustomerPicker value={String(value ?? '')} onChange={onChange} emptyLabel="顧客名で検索して選択" />
    </div>
  );
  if (column.dataType === 'boolean') return (
    <label className="master-create-checkbox" htmlFor={id}>
      <input id={id} type="checkbox" checked={Boolean(value)} disabled={disabled} onChange={(event) => onChange(event.target.checked)} />
      <span>{column.label}</span>
    </label>
  );
  if (column.foreignKeyTarget) return (
    <label className={`master-create-field ${column.name === 'customer_id' ? 'master-create-customer' : ''}`} htmlFor={id}>
      <span>{column.label}{column.required ? <b>必須</b> : null}</span>
      <div className="master-reference-input">
        <select id={id} value={String(value ?? '')} required={column.required} disabled={disabled} onChange={(event) => onChange(event.target.value)}>
          <option value="">{column.required ? '選択してください' : '指定なし'}</option>
          {references.map((row) => <option key={row.id} value={row.id}>{referenceLabel(column.foreignKeyTarget as string, row)}</option>)}
        </select>
        <output title={String(value ?? '')}>{value ? String(value) : 'IDは選択後に表示'}</output>
      </div>
    </label>
  );
  const options = SELECT_OPTIONS[column.name];
  const common = { id, required: column.required, disabled, value: value === null || value === undefined ? '' : String(value) };
  return (
    <label className="master-create-field" htmlFor={id}>
      <span>{column.label}{column.required ? <b>必須</b> : null}</span>
      {options ? (
        <select {...common} onChange={(event) => onChange(event.target.value)}>
          <option value="">選択してください</option>
          {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select>
      ) : MULTILINE_COLUMNS.has(column.name) ? (
        <textarea {...common} rows={3} onChange={(event) => onChange(event.target.value)} />
      ) : (
        <input {...common} type={inputType(column)} step={column.dataType === 'integer' ? 1 : column.dataType === 'numeric' ? 'any' : undefined} onChange={(event) => onChange(event.target.value)} />
      )}
    </label>
  );
}

function referenceLabel(target: string, row: MasterTableRow): string {
  const keys = target === 'customers'
    ? ['clinic_name', 'customer_code']
    : target === 'suppliers'
      ? ['supplier_name', 'supplier_code']
      : target === 'products'
        ? ['product_name', 'product_code', 'model_no']
        : ['name', 'code'];
  const parts = keys.map((key) => row.values[key]).filter((item) => item !== null && item !== undefined && item !== '').map(String);
  return parts.length ? parts.join(' / ') : row.id;
}

function inputType(column: MasterTableColumn): 'text' | 'number' | 'date' | 'email' {
  if (column.dataType === 'integer' || column.dataType === 'numeric') return 'number';
  if (column.dataType === 'date') return 'date';
  if (column.name === 'email') return 'email';
  return 'text';
}
