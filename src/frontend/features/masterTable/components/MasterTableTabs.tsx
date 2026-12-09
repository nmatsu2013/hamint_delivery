import type { MasterTableSummary } from '../types/masterTable';

interface Props {
  tables: MasterTableSummary[];
  selectedName: string;
  onChange: (tableName: string) => void;
}

export function MasterTableTabs({ tables, selectedName, onChange }: Props) {
  return (
    <div className="master-tabs" role="tablist" aria-label="マスタテーブル">
      {tables.map((table) => (
        <button
          key={table.name}
          type="button"
          role="tab"
          aria-selected={table.name === selectedName}
          className={table.name === selectedName ? 'master-tab active' : 'master-tab'}
          onClick={() => onChange(table.name)}
        >
          <MasterTabIcon name={table.name} />
          <span>{table.label}</span>
        </button>
      ))}
    </div>
  );
}

function MasterTabIcon({ name }: { name: string }) {
  const common = {
    width: 15,
    height: 15,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.9,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true,
  };

  if (name === 'customer_addresses') {
    return <svg {...common}><path d="M3 7h11v9H3zM14 10h4l3 3v3h-7z"/><circle cx="7" cy="18" r="2"/><circle cx="18" cy="18" r="2"/></svg>;
  }
  if (name === 'customer_name_aliases' || name === 'supplier_contacts') {
    return <svg {...common}><circle cx="9" cy="8" r="3"/><path d="M3.5 19c.5-4 2.3-6 5.5-6s5 2 5.5 6M16 8a2.5 2.5 0 1 1 0 5M17 14c2.2.4 3.4 2 3.5 5"/></svg>;
  }
  if (name === 'suppliers' || name === 'customs_brokers') {
    return <svg {...common}><path d="M4 21V5l8-3v19M12 8h8v13M7 7h2M7 11h2M7 15h2M15 12h2M15 16h2M2 21h20"/></svg>;
  }
  if (name === 'products') {
    return <svg {...common}><path d="m4 7 8-4 8 4-8 4zM4 7v10l8 4 8-4V7M12 11v10"/></svg>;
  }
  if (name === 'import_fees') {
    return <svg {...common}><path d="m3 14 7-3 4-8 2 1-2 7 6 3-1 2-7-1-4 6-2-1 2-6-5 2z"/></svg>;
  }
  if (name.includes('price') || name.includes('fee') || name === 'customer_discount_rates') {
    return <svg {...common}><circle cx="12" cy="12" r="9"/><path d="M8 8h8M8 12h8M12 8v9M9 15h6"/></svg>;
  }
  if (name === 'option_values') {
    return <svg {...common}><path d="M4 6h16M4 12h16M4 18h16"/><circle cx="8" cy="6" r="2"/><circle cx="15" cy="12" r="2"/><circle cx="10" cy="18" r="2"/></svg>;
  }
  if (name === 'deal_types') {
    return <svg {...common}><path d="M5 7h12l-3-3M19 17H7l3 3M17 7l-3 3M7 17l3-3"/></svg>;
  }
  return <svg {...common}><path d="M5 4h14v16H5zM8 8h8M8 12h8M8 16h5"/></svg>;
}
