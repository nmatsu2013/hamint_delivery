import 'dotenv/config';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { Client } from 'pg';
import { createPgConfig } from '../src/server/config/pg';

interface LedgerRow {
  row: number;
  supplier: string;
  category: string;
  classification2: string;
  ledgerProductNo: string;
  productName: string;
  newPrice: string;
  unitPrice: string;
  shippingFeeNote: string;
  productSpec: string;
  uspNeedle: string;
  threadLength: string;
  shelfLife: string;
  unit: string;
  productNameEn: string;
  note: string;
  englishUnit: string;
  piecesPerUnit: string;
  priceNote: string;
  quantityDiscount: string;
  packagingNote: string;
  manufacturer: string;
  annualQuantityDiscount: string;
  referencePrice: string;
  oldShippingFeeNote: string;
  revisedShippingFeeNote: string;
  alternateProductNameEn: string;
  revisedProductNo: string;
  annualQuantityCode: string;
}

const execute = process.argv.includes('--execute');
if (!execute) throw new Error('本番データを書き換えるには --execute を指定してください');
const connectionString = process.env.DATABASE_URL;
if (!connectionString) throw new Error('DATABASE_URL が設定されていません');
const databaseUrl = connectionString;

const workbook = path.resolve(process.cwd(), 'help/doc/製品台帳.xlsx');
const parser = path.resolve(process.cwd(), 'scripts/read-product-ledger.py');
const rows = JSON.parse(execFileSync('python3', [parser, workbook], { encoding: 'utf8' })) as LedgerRow[];
if (rows.length < 1) throw new Error('製品台帳に製品がありません');

const nullable = (value: string): string | null => value.trim() || null;
const numberValue = (value: string): number | null => {
  const normalized = value.replace(/[\s,，￥¥\\]/g, '').trim();
  if (!normalized || !/^-?\d+(?:\.\d+)?$/.test(normalized)) return null;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
};
const integerValue = (value: string): number | null => {
  const parsed = numberValue(value);
  return parsed === null ? null : Math.max(0, Math.trunc(parsed));
};
const supplierAliases: Record<string, string> = {
  MINPUS: 'MINPLUS',
  Minplus: 'MINPLUS',
  '在庫なしザイコ': 'LINKUS',
};
const normalizeSupplier = (value: string, previous: string): string =>
  (supplierAliases[value] ?? value.trim()) || previous || '仕入先未設定';
const safeCode = (value: string): string =>
  value.normalize('NFKC').replace(/\s+/g, '-').replace(/[^0-9A-Za-zぁ-んァ-ヶ一-龠々ー._-]/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '');

async function main(): Promise<void> {
  const client = new Client(createPgConfig(databaseUrl));
  await client.connect();
  try {
  await client.query('begin');
  await client.query(`truncate table
    ai_order_daily_counts, ai_order_events, ai_order_sessions,
    audit_logs, todo_tasks, order_status_notes,
    invoice_amount_history, invoice_payment_status_history,
    payment_import_rows, payment_import_batches, payments, invoice_lines, invoices,
    delivery_schedules, lot_movements, shipment_lines, shipments, lots,
    import_application_fees, import_documents, import_applications,
    purchase_order_lines, purchase_orders,
    sales_order_lines, sales_orders,
    quotation_lines, quotations,
    customer_discount_rates, customer_prices, supplier_prices, import_fees,
    customer_profile_images, customer_information_histories, customer_name_aliases,
    doctor_profile_images, doctor_information_histories, doctors,
    customer_addresses, customers, products
    restart identity cascade`);

  const customer = await client.query<{ id: string }>(
    `insert into customers
      (customer_code, clinic_name, clinic_name_kana, postal_code, address, billing_cycle, is_active)
     values ('C001', 'ルラ美容クリニック', 'ルラビヨウクリニック', '150-0043',
       '東京都渋谷区道玄坂1丁目12-1 渋谷マークシティウエスト 16階', 'per_order', true)
     returning id`,
  );
  const customerId = customer.rows[0]!.id;
  await client.query(
    `insert into customer_name_aliases
       (customer_id, alias, alias_normalized, alias_kind, is_active)
     values ($1, 'ルラ美容クリニック', 'ルラ美容クリニック', 'ja', true)
     on conflict do nothing`,
    [customerId],
  );
  for (const [name, isDefault] of [['渋谷本院', true], ['大阪本院', false]] as const) {
    await client.query(
      `insert into customer_addresses
        (customer_id, ship_to_name, postal_code, address, tel, is_default, is_active)
       values ($1, $2, '150-0043',
         '東京都渋谷区道玄坂1丁目12-1 渋谷マークシティウエスト 16階', '', $3, true)`,
      [customerId, name, isDefault],
    );
  }

  let previousSupplier = '';
  const supplierNames: string[] = [];
  for (const row of rows) {
    previousSupplier = normalizeSupplier(row.supplier, previousSupplier);
    supplierNames.push(previousSupplier);
  }
  const supplierIds = new Map<string, string>();
  for (const [index, name] of [...new Set(supplierNames)].entries()) {
    const existing = await client.query<{ id: string }>(
      'select id from suppliers where lower(supplier_name) = lower($1) limit 1',
      [name],
    );
    if (existing.rows[0]) {
      supplierIds.set(name, existing.rows[0].id);
      continue;
    }
    const code = `LEDGER-${String(index + 1).padStart(3, '0')}`;
    const inserted = await client.query<{ id: string }>(
      `insert into suppliers (supplier_code, supplier_name, country, currency, is_active)
       values ($1, $2, 'KR', 'KRW', true) returning id`,
      [code, name],
    );
    supplierIds.set(name, inserted.rows[0]!.id);
  }

  previousSupplier = '';
  const usedCodes = new Set<string>();
  for (const row of rows) {
    previousSupplier = normalizeSupplier(row.supplier, previousSupplier);
    const supplierId = supplierIds.get(previousSupplier);
    if (!supplierId) throw new Error(`仕入先を解決できません: ${previousSupplier}`);
    const sourceCode = row.revisedProductNo || row.ledgerProductNo || `LEDGER-${String(row.row).padStart(4, '0')}`;
    let productCode = safeCode(sourceCode) || `LEDGER-${String(row.row).padStart(4, '0')}`;
    if (usedCodes.has(productCode)) productCode = `${productCode}-R${row.row}`;
    usedCodes.add(productCode);
    const modelNo = productCode;
    const pieces = integerValue(row.piecesPerUnit);
    const newPrice = numberValue(row.newPrice);

    const product = await client.query<{ id: string }>(
      `insert into products (
        product_code, product_name, product_name_en, model_no, supplier_id,
        category, classification_2, ledger_product_no, new_price, ledger_unit_price,
        shipping_fee_note, product_spec, usp_needle, thread_length, shelf_life,
        spec_note, pack_qty, unit, english_unit, pieces_per_unit,
        price_note, quantity_discount, packaging_note, manufacturer,
        annual_quantity_discount, reference_price, old_shipping_fee_note,
        revised_shipping_fee_note, alternate_product_name_en, revised_product_no,
        annual_quantity_code, ledger_source_row, is_lot_managed, is_expiry_managed, is_active
      ) values (
        $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,
        $11,$12,$13,$14,$15,$16,$17,$18,$19,$20,
        $21,$22,$23,$24,$25,$26,$27,$28,$29,$30,
        $31,$32,true,true,true
      ) returning id`,
      [
        productCode, row.productName, nullable(row.productNameEn), modelNo, supplierId,
        nullable(row.category), nullable(row.classification2), nullable(row.ledgerProductNo), newPrice, numberValue(row.unitPrice),
        nullable(row.shippingFeeNote), nullable(row.productSpec), nullable(row.uspNeedle), nullable(row.threadLength), nullable(row.shelfLife),
        nullable(row.note), pieces && pieces > 0 ? pieces : 1, row.unit || '個', nullable(row.englishUnit), pieces,
        nullable(row.priceNote), nullable(row.quantityDiscount), nullable(row.packagingNote), nullable(row.manufacturer),
        nullable(row.annualQuantityDiscount), numberValue(row.referencePrice), nullable(row.oldShippingFeeNote),
        nullable(row.revisedShippingFeeNote), nullable(row.alternateProductNameEn), nullable(row.revisedProductNo),
        nullable(row.annualQuantityCode), row.row,
      ],
    );
    if (newPrice !== null) {
      await client.query(
        `insert into supplier_prices (product_id, unit_cost, currency, valid_from, valid_to, is_active)
         values ($1, $2, 'KRW', current_date, '2099-12-31', true)`,
        [product.rows[0]!.id, newPrice],
      );
    }
  }
    await client.query('commit');
    console.log(JSON.stringify({ products: rows.length, customer: 'ルラ美容クリニック', destinations: 2, suppliers: supplierIds.size }));
  } catch (error) {
    await client.query('rollback');
    throw error;
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
