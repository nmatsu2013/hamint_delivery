begin;

create table if not exists exchange_rates (
  id uuid primary key default gen_random_uuid(),
  from_currency char(3) not null check (from_currency in ('JPY', 'USD', 'KRW')),
  to_currency char(3) not null check (to_currency in ('JPY', 'USD', 'KRW')),
  rate numeric(20, 8) not null check (rate > 0),
  valid_from date not null,
  valid_to date not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  updated_by uuid,
  check (from_currency <> to_currency),
  check (valid_to >= valid_from),
  exclude using gist (
    from_currency with =,
    to_currency with =,
    daterange(valid_from, valid_to, '[]') with &&
  ) where (is_active)
);

alter table invoice_lines add column if not exists source_amount numeric;
alter table invoice_lines add column if not exists source_currency char(3);
alter table invoice_lines add column if not exists exchange_rate numeric(20, 8);

update invoice_lines
set source_amount = amount,
    source_currency = currency,
    exchange_rate = 1
where source_amount is null;

alter table invoice_lines alter column source_amount set not null;
alter table invoice_lines alter column source_currency set not null;
alter table invoice_lines alter column exchange_rate set not null;
alter table invoice_lines add constraint invoice_lines_source_currency_check
  check (source_currency in ('JPY', 'USD', 'KRW'));
alter table invoice_lines add constraint invoice_lines_exchange_rate_check
  check (exchange_rate > 0);

commit;
