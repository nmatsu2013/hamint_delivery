import 'dotenv/config';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { Client } from 'pg';
import { createPgConfig } from '../src/server/config/pg';

interface AdjustmentRow {
  productCode: string;
  productName: string;
  productNameEn: string;
  amount: number;
  orderLineType: 'shipping' | 'discount';
  sourceSheet: string;
  sourceRow: number;
  rangeLabel: string;
  description: string;
}

if (!process.argv.includes('--execute')) {
  throw new Error('データを取り込むには --execute を指定してください');
}
const connectionString = process.env.DATABASE_URL;
if (!connectionString) throw new Error('DATABASE_URL が設定されていません');

const workbook = path.resolve(process.cwd(), 'help/doc/製品台帳.xlsx');
const parser = path.resolve(process.cwd(), 'scripts/read-order-adjustments.py');
const rows = JSON.parse(execFileSync('python3', [parser, workbook], { encoding: 'utf8' })) as AdjustmentRow[];
if (rows.length === 0) throw new Error('送料・値引きデータが見つかりません');

async function main(): Promise<void> {
  const client = new Client(createPgConfig(connectionString!));
  await client.connect();
  try {
    await client.query('begin');
    const supplier = await client.query<{ id: string }>(
      `insert into suppliers
         (supplier_code, supplier_name, country, currency, note, is_active)
       values ('ORDER-ADJUSTMENTS', '受注調整項目', 'JP', 'JPY',
         '製品台帳の送料・値引きシートから自動取込', true)
       on conflict (supplier_code) do update set
         supplier_name = excluded.supplier_name,
         note = excluded.note,
         is_active = true,
         updated_at = now()
       returning id`,
    );
    for (const row of rows) {
      await client.query(
        `insert into products (
           product_code, product_name, product_name_en, model_no, supplier_id,
           category, spec_note, pack_qty, unit, is_lot_managed, is_expiry_managed,
           order_line_type, adjustment_unit_price, ledger_source_row, is_active
         ) values ($1,$2,$3,$1,$4,'送料・値引き',$5,1,'件',false,false,$6,$7,$8,true)
         on conflict (product_code) do update set
           product_name = excluded.product_name,
           product_name_en = excluded.product_name_en,
           supplier_id = excluded.supplier_id,
           category = excluded.category,
           spec_note = excluded.spec_note,
           pack_qty = 1,
           unit = '件',
           is_lot_managed = false,
           is_expiry_managed = false,
           order_line_type = excluded.order_line_type,
           adjustment_unit_price = excluded.adjustment_unit_price,
           ledger_source_row = excluded.ledger_source_row,
           is_active = true,
           updated_at = now()`,
        [
          row.productCode,
          row.productName,
          row.productNameEn || null,
          supplier.rows[0]!.id,
          `${row.sourceSheet} ${row.rangeLabel} ${row.description}`.trim(),
          row.orderLineType,
          row.amount,
          row.sourceRow,
        ],
      );
    }
    await client.query('commit');
    const shipping = rows.filter((row) => row.orderLineType === 'shipping').length;
    const discount = rows.length - shipping;
    console.log(JSON.stringify({ imported: rows.length, shipping, discount }));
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
