begin;

alter table supplier_prices drop constraint if exists supplier_prices_currency_check;
alter table supplier_prices add constraint supplier_prices_currency_check
  check (currency in ('JPY', 'USD', 'KRW'));

alter table suppliers drop constraint if exists suppliers_currency_check;
alter table suppliers add constraint suppliers_currency_check
  check (currency in ('JPY', 'USD', 'KRW'));

commit;
