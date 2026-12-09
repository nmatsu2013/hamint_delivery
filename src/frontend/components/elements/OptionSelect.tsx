import { useOptions } from '../../features/options/api/optionsApi';
import type { OptionListKey } from '../../types/api';

interface OptionSelectProps {
  id?: string;
  listKey: OptionListKey;
  value: string | null | undefined;
  onChange: (next: string | null) => void;
  emptyLabel?: string;
  required?: boolean;
  disabled?: boolean;
}

export function OptionSelect({
  id,
  listKey,
  value,
  onChange,
  emptyLabel = '（未設定）',
  required = false,
  disabled = false,
}: OptionSelectProps) {
  const { data: options = [], isLoading } = useOptions(listKey);
  const current = value ?? '';
  const hasCurrent =
    current !== '' && options.some((option) => option.value === current);

  return (
    <select
      id={id}
      value={current}
      required={required}
      disabled={disabled || isLoading}
      onChange={(event) => {
        const next = event.target.value;
        onChange(next === '' ? null : next);
      }}
    >
      <option value="">{emptyLabel}</option>
      {!hasCurrent && current !== '' ? (
        <option value={current}>{current}</option>
      ) : null}
      {options.map((option) => (
        <option key={option.id} value={option.value}>
          {option.value}
        </option>
      ))}
    </select>
  );
}
