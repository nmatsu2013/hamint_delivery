import 'dotenv/config';
import { Client, type PoolClient } from 'pg';
import { createPgConfig } from '../src/server/config/pg';

const connectionString = process.env.DATABASE_URL;
if (!connectionString) throw new Error('DATABASE_URL が設定されていません');
const databaseUrl = connectionString;

interface ProductRow {
  id: string;
  product_code: string;
  product_name: string;
  supplier_id: string;
  new_price: string;
  pack_qty: number;
  unit: string;
}

interface Pattern {
  no: number;
  orderNo: string;
  orderDate: string;
  requestedDate: string;
  status: string;
  quantity: number;
  unitPrice: number;
  destination: '渋谷本院' | '大阪本院';
  note: string;
}

const patterns: Pattern[] = [
  { no: 1, orderNo: 'so261201-01', orderDate: '2026-12-01', requestedDate: '2026-12-15', status: '受付', quantity: 3, unitPrice: 3_900, destination: '渋谷本院', note: '確認用① 受注済み・未請求' },
  { no: 2, orderNo: 'so261202-01', orderDate: '2026-12-02', requestedDate: '2026-12-16', status: '受付', quantity: 5, unitPrice: 4_100, destination: '大阪本院', note: '確認用② 請求済み・未入金' },
  { no: 3, orderNo: 'so261203-01', orderDate: '2026-12-03', requestedDate: '2026-12-17', status: '受付', quantity: 4, unitPrice: 4_200, destination: '渋谷本院', note: '確認用③ 入金済み・未発注' },
  { no: 4, orderNo: 'so261204-01', orderDate: '2026-12-04', requestedDate: '2026-12-18', status: '発注済', quantity: 6, unitPrice: 4_000, destination: '大阪本院', note: '確認用④ 発注済み' },
  { no: 5, orderNo: 'so261205-01', orderDate: '2026-12-05', requestedDate: '2026-12-19', status: '発注済', quantity: 8, unitPrice: 4_300, destination: '渋谷本院', note: '確認用⑤ 輸入申請済み・AWB未確定' },
  { no: 6, orderNo: 'so261207-01', orderDate: '2026-12-07', requestedDate: '2026-12-21', status: '輸送中', quantity: 10, unitPrice: 4_100, destination: '大阪本院', note: '確認用⑥ AWB受領・配送業者へ連絡済み' },
  { no: 7, orderNo: 'so261209-01', orderDate: '2026-12-09', requestedDate: '2026-12-10', status: '完了', quantity: 5, unitPrice: 4_400, destination: '渋谷本院', note: '確認用⑦ クリニックへの配送完了' },
];

async function insertInvoice(
  client: PoolClient | Client,
  pattern: Pattern,
  customerId: string,
  salesOrderLineId: string,
  paid: boolean,
): Promise<void> {
  const subtotal = pattern.quantity * pattern.unitPrice;
  const amount = Math.round(subtotal * 1.1);
  const invoiceNo = `inv${pattern.orderNo.slice(2)}`;
  const invoiceDate = pattern.orderDate;
  const paidDate = `2026-12-${String(Math.min(10, Number(pattern.orderDate.slice(-2)) + 1)).padStart(2, '0')}`;
  const invoice = await client.query<{ id: string }>(
    `insert into invoices
      (invoice_no, customer_id, invoice_date, due_date, amount, status, invoice_type,
       sent_date, send_method, payment_notified_date, payment_status)
     values ($1,$2,$3,'2026-12-31',$4,$5,'per_order',$3,'メール',$6,$7)
     returning id`,
    [invoiceNo, customerId, invoiceDate, amount, paid ? '入金済' : '請求済', paid ? paidDate : null, paid ? 'paid' : 'unpaid'],
  );
  const invoiceId = invoice.rows[0]!.id;
  await client.query(
    `insert into invoice_lines (invoice_id, sales_order_line_id, amount, currency)
     values ($1,$2,$3,'JPY')`,
    [invoiceId, salesOrderLineId, subtotal],
  );
  if (paid) {
    await client.query(
      `insert into payments (invoice_id, paid_date, paid_amount, currency, method)
       values ($1,$2,$3,'JPY','銀行振込')`,
      [invoiceId, paidDate, amount],
    );
    await client.query(
      `insert into invoice_payment_status_history
        (invoice_id, from_status, to_status, changed_on, note)
       values ($1,'unpaid','paid',$2,'確認用データの入金登録')`,
      [invoiceId, paidDate],
    );
  }
}

async function main(): Promise<void> {
  if (!process.argv.includes('--execute')) throw new Error('投入するには --execute を指定してください');
  const client = new Client(createPgConfig(databaseUrl));
  await client.connect();
  try {
    await client.query('begin');
    const duplicate = await client.query<{ count: string }>(
      `select count(*) from sales_orders where order_no = any($1::text[])`,
      [patterns.map((item) => item.orderNo)],
    );
    if (Number(duplicate.rows[0]?.count ?? 0) > 0) {
      throw new Error('確認用受注が既に存在します。重複投入は行いません');
    }

    const customer = await client.query<{ id: string }>(
      `select id from customers where clinic_name='ルラ美容クリニック' and is_active limit 1`,
    );
    const customerId = customer.rows[0]?.id;
    if (!customerId) throw new Error('ルラ美容クリニックが見つかりません');
    const destinations = await client.query<{ id: string; ship_to_name: string }>(
      `select id,ship_to_name from customer_addresses where customer_id=$1 and is_active`,
      [customerId],
    );
    const destinationIds = new Map(destinations.rows.map((row) => [row.ship_to_name, row.id]));
    const products = await client.query<ProductRow>(
      `select p.id,p.product_code,p.product_name,p.supplier_id,p.new_price,p.pack_qty,p.unit
       from products p where p.is_active and p.new_price is not null
       order by p.ledger_source_row limit 7`,
    );
    if (products.rows.length < 7) throw new Error('確認用受注に必要な製品が不足しています');
    const applicationType = await client.query<{ id: string; type_name: string }>(
      `select id,type_name from import_application_types
       where type_code='MEDICAL_PROFESSIONAL' and is_active limit 1`,
    );
    if (!applicationType.rows[0]) throw new Error('輸入申請種別が見つかりません');

    const created: Array<{ pattern: Pattern; product: ProductRow; lineId: string; orderId: string }> = [];
    for (const [index, pattern] of patterns.entries()) {
      const product = products.rows[index]!;
      const destinationId = destinationIds.get(pattern.destination);
      if (!destinationId) throw new Error(`配送先が見つかりません: ${pattern.destination}`);
      const subtotal = pattern.quantity * pattern.unitPrice;
      const order = await client.query<{ id: string }>(
        `insert into sales_orders
          (order_no,order_date,customer_id,ship_to_id,requested_date,status,total_amount,
           currency,note,order_channel,deal_type,billing_note)
         values ($1,$2,$3,$4,$5,$6,$7,'JPY',$8,'メール','既存','確認用進捗パターン')
         returning id`,
        [pattern.orderNo, pattern.orderDate, customerId, destinationId, pattern.requestedDate, pattern.status, subtotal, pattern.note],
      );
      const line = await client.query<{ id: string }>(
        `insert into sales_order_lines
          (sales_order_id,product_id,quantity,unit_price,currency,line_status,order_unit,
           piece_qty,product_note,stock_check_status,list_unit_price,discount_rate,price_source)
         values ($1,$2,$3,$4,'JPY',$5,$6,$7,$8,'確認済',$4,0,'manual') returning id`,
        [order.rows[0]!.id, product.id, pattern.quantity, pattern.unitPrice, pattern.status, product.unit, pattern.quantity * product.pack_qty, pattern.note],
      );
      await client.query(
        `insert into order_status_notes (sales_order_id,noted_on,content)
         values ($1,$2,$3)`,
        [order.rows[0]!.id, pattern.orderDate, pattern.note],
      );
      created.push({ pattern, product, lineId: line.rows[0]!.id, orderId: order.rows[0]!.id });
    }

    // ②〜⑦は請求済み、③〜⑦は入金済みにする。
    for (const item of created.slice(1)) {
      await insertInvoice(client, item.pattern, customerId, item.lineId, item.pattern.no >= 3);
    }

    const purchaseOrders = new Map<number, { poId: string; poLineId: string }>();
    for (const item of created.filter(({ pattern }) => pattern.no >= 4)) {
      const { pattern, product } = item;
      const poNo = `po${pattern.orderNo.slice(2)}`;
      const orderedDate = pattern.orderDate;
      const totalCost = pattern.quantity * Number(product.new_price);
      const po = await client.query<{ id: string }>(
        `insert into purchase_orders
          (po_no,supplier_id,ordered_date,promised_date,currency,total_amount,status,note,
           box_status,packing_list_status,payoneer_submitted_date)
         values ($1,$2,$3,$4,'KRW',$5,$6,$7,'確認済','作成済',$3) returning id`,
        [poNo, product.supplier_id, orderedDate, pattern.requestedDate, totalCost, pattern.no === 7 ? '入荷完了' : pattern.no === 6 ? '配達中' : '発注済', pattern.note],
      );
      const poLine = await client.query<{ id: string }>(
        `insert into purchase_order_lines
          (purchase_order_id,product_id,quantity,unit_cost,currency,sales_order_line_id)
         values ($1,$2,$3,$4,'KRW',$5) returning id`,
        [po.rows[0]!.id, product.id, pattern.quantity, Number(product.new_price), item.lineId],
      );
      purchaseOrders.set(pattern.no, { poId: po.rows[0]!.id, poLineId: poLine.rows[0]!.id });
    }

    for (const item of created.filter(({ pattern }) => pattern.no >= 5)) {
      const { pattern } = item;
      const purchase = purchaseOrders.get(pattern.no)!;
      const hasAwb = pattern.no >= 6;
      const awb = hasAwb ? `AWB-2612-${String(pattern.no).padStart(3, '0')}` : null;
      const carrierSubmittedDate = pattern.no === 6 ? '2026-12-08' : pattern.no === 7 ? '2026-12-10' : null;
      const applicationNo = `ia${pattern.orderNo.slice(2)}`;
      const appliedDate = pattern.orderDate;
      const application = await client.query<{ id: string }>(
        `insert into import_applications
          (application_no,purchase_order_id,application_type,application_type_id,applied_date,
           status,mhlw_status,customs_status,customs_broker,mhlw_application_no,
           carrier_submitted_date,awb_no,note,currency,import_permit_date)
         values ($1,$2,$3,$4,$5,$6,$7,$8,'サンプル通関（株）',$9,$10,$11,$12,'JPY',$13)
         returning id`,
        [
          applicationNo, purchase.poId, applicationType.rows[0]!.type_name,
          applicationType.rows[0]!.id, appliedDate,
          hasAwb ? '承認' : '申請済', hasAwb ? '確認済（許可証受領）' : '申請済',
          pattern.no === 7 ? '通関済' : hasAwb ? '許可証を通関部へ送付済' : '未着手',
          `MHLW-2612-${pattern.no}`, carrierSubmittedDate, awb, pattern.note,
          pattern.no === 7 ? '2026-12-10' : null,
        ],
      );
      for (const documentName of ['インボイス', 'パッキングリスト']) {
        await client.query(
          `insert into import_documents (application_id,document_name,submitted_date)
           values ($1,$2,$3)`,
          [application.rows[0]!.id, documentName, appliedDate],
        );
      }
      if (hasAwb) {
        const international = await client.query<{ id: string }>(
          `insert into shipments
            (shipment_no,direction,purchase_order_id,shipped_date,carrier,tracking_no,status,
             transport_mode,bl_awb_no,etd,eta,carrier_booked_date,scheduled_delivery_date,note)
           values ($1,'international',$2,$3,'DHL',$4,$5,'航空便',$4,$3,$6,$3,$6,$7)
           returning id`,
          [`in${pattern.orderNo.slice(2)}`, purchase.poId, pattern.orderDate, awb, pattern.no === 7 ? '納品済' : '輸送中', pattern.requestedDate, pattern.note],
        );
        await client.query(
          `insert into shipment_lines (shipment_id,purchase_order_line_id,quantity)
           values ($1,$2,$3)`,
          [international.rows[0]!.id, purchase.poLineId, pattern.quantity],
        );
      }
    }

    // ⑦は入庫ロットとクリニックへの国内配送完了まで作る。
    const delivered = created.find(({ pattern }) => pattern.no === 7)!;
    const deliveredPurchase = purchaseOrders.get(7)!;
    const lot = await client.query<{ id: string }>(
      `insert into lots
        (product_id,lot_no,expiry_date,manufactured_date,purchase_order_line_id,
         received_qty,on_hand_qty,status)
       values ($1,'LOT-261209-01','2028-12-31','2026-10-01',$2,$3,0,'使用可') returning id`,
      [delivered.product.id, deliveredPurchase.poLineId, delivered.pattern.quantity],
    );
    await client.query(
      `insert into lot_movements (lot_id,movement_type,quantity,source_type,source_id)
       values ($1,'receipt',$2,'purchase_order_line',$3)`,
      [lot.rows[0]!.id, delivered.pattern.quantity, deliveredPurchase.poLineId],
    );
    const deliveredShipTo = destinationIds.get(delivered.pattern.destination)!;
    const domestic = await client.query<{ id: string }>(
      `insert into shipments
        (shipment_no,direction,sales_order_id,ship_to_id,shipped_date,carrier,tracking_no,
         delivered_date,status,scheduled_delivery_date,note)
       values ('sh261209-01','domestic',$1,$2,'2026-12-09','ヤマト運輸','YMT-261209-001',
         '2026-12-10','納品済','2026-12-10',$3) returning id`,
      [delivered.orderId, deliveredShipTo, delivered.pattern.note],
    );
    const domesticLine = await client.query<{ id: string }>(
      `insert into shipment_lines (shipment_id,sales_order_line_id,lot_id,quantity)
       values ($1,$2,$3,$4) returning id`,
      [domestic.rows[0]!.id, delivered.lineId, lot.rows[0]!.id, delivered.pattern.quantity],
    );
    await client.query(
      `insert into lot_movements
        (lot_id,movement_type,quantity,source_type,source_id,customer_id,ship_to_id)
       values ($1,'shipment',$2,'shipment_line',$3,$4,$5)`,
      [lot.rows[0]!.id, delivered.pattern.quantity, domesticLine.rows[0]!.id, customerId, deliveredShipTo],
    );

    await client.query('commit');
    console.log(JSON.stringify({ orders: 7, invoices: 6, paidInvoices: 5, purchaseOrders: 4, importApplications: 3, shipments: 3, delivered: 1 }));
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
