# オーダー管理表（Excel）に合わせたマイグレーション変更案

作成日：2026-11-27
元資料：`spec/オーダー管理表項目のみ.xlsx`
対象スキーマ：`migration/create.sql`、`0002_spec_detail.sql`〜`0004_remove_roles.sql`

---

## 0. 結論

- 現行の Excel 運用は **「受注明細 1 行 = 1 行」** で、受注・請求（前請求）・入金・発注・薬監・国際宅配（韓国 → クリニック直送）・配達までを横に並べて管理している。
- 現行スキーマはこの流れの大半（受注・発注・請求・入金・輸入申請・輸送）を持っているが、次の **5 点が足りない／合わない**。
  1. **見積**を保存するテーブルがない（`見積` / `e-clinic見積` シート）。
  2. **選択肢マスタ**がない（`リスト` シート：営業担当、受注方法、送付方法、単位、輸送業者など）。
  3. **韓国から DHL 等でクリニックへ直送**する輸送を表せない。`shipments` の CHECK 制約が「国際輸送 = 発注のみ」「国内配送 = 受注のみ」に分けているため。
  4. **月締め請求**（20日締め／末締め）と、請求書送付日・送付方法・入金通知日などの請求管理項目がない。
  5. 営業担当、受注方法、振込名義、薬監のオンライン申請番号、配送備考、状況メモなど、**運用列の受け皿**がない。
- `create.sql` は適用済み（`scripts/migrate.ts` の `schema_migrations` で管理）なので **書き換えない**。
  新規ファイル **`migration/0005_order_management_sheet.sql`** を追加する。SQL 全文は第 6 章。

---

## 1. Excel ファイルの構成

| シート | 範囲 | 内容 | 対応 |
|---|---|---|---|
| `Sheet1` | A1:AT1（ヘッダーのみ） | オーダー管理表本体（受注〜配達の進捗） | 既存テーブルに列追加 + 一覧ビュー `v_order_management` |
| `見積` | A1:M214 | 見積の記録（全顧客） | 新規 `quotations` / `quotation_lines` |
| `e-clinic見積` | A1:M128 | e-clinic 専用の見積（`見積` と重複あり） | `quotations` に統合（顧客で絞り込む） |
| `リスト` | A1:K15 | プルダウンの選択肢 | 新規 `option_values` |
| `20日締め請求先` | A1:AE13 | 月締めで請求する施設と請求状況 | `customers` / `invoices` に列追加 |

Excel から分かった補足：

- 入力規則（プルダウン）は `Sheet1!AB列` と `20日締め請求先!V1` が `リスト!K1:K4`（輸送業者）を参照している。
- 外部ブック参照が 2 種類ある。
  - `施設台帳nakano.xlsx` の `施設一覧`：`Sheet1!AM1`（5 列目）、`20日締め請求先!M列`（26 列目 = 振込名義）
  - `製品台帳*.xlsx` の `製品一覧`：見積シートの `F列`（10 列目 = 単位）
  → 施設台帳は `customers`、製品台帳は `products` にあたる。DB 化した後は VLOOKUP ではなく JOIN で表示する。
- 見積シートの `G列` は `=E*8` や `=E*AK`。「注文数量 × 入数」で本数を出している（入数 = `products.pack_qty`）。
- セルのコメント：
  - `Sheet1!A1`（ほか見積シートも同じ）：「請求書へのリンクを貼る」→ 請求書ファイルの URL を持つ列が必要。
  - `Sheet1!AO1`：「入金+21」
  - `20日締め請求先!X1`：「発送日が？のときは萌さんに、配達予定日の？は中野に確認ください。」→ 日付が未確定の状態がある。`?` は文字として入れず、NULL（未確定）で表す。
- `20日締め請求先!AE列` は「予定日はセル黄色・青字、完了日は黒字」と、**セルの色で予定と実績を書き分けている**。DB では `scheduled_delivery_date`（予定）と `delivered_date`（実績）の 2 列に分ける。

---

## 2. 各シートのテーブル定義（列 → DB 対応）

凡例：**既存** = 現行スキーマにある列を使う／**追加** = 0005 で追加する列／**算出** = 保存せずビューで計算する／**要確認** = 第 9 章で確認が必要

### 2.1 `Sheet1`（オーダー管理表）

1 行 = 受注明細（`sales_order_lines`）1 件。一覧はビュー `v_order_management`（第 6 章）で再現する。

| 列 | Excel 項目 | DB テーブル.カラム | 型 | 区分 | 備考 |
|---|---|---|---|---|---|
| A | 請求書番号 | `invoices.invoice_no` | text | 既存 | 請求書へのリンクは `invoices.document_url`（追加） |
| B | （見出しなし） | `customers.customer_symbol` | text | 追加・要確認 | `20日締め請求先!A列「記号」`（ⓔ, Lu, Ⓧ…）と同じものと判断した |
| C | 施設名 | `customers.clinic_name`（`sales_orders.customer_id` 経由） | text | 既存 | |
| D | 営業担当 | `sales_orders.sales_rep` | text | 追加 | 選択肢 `sales_rep`（市山／小林／両方／福田） |
| E | 商品名 | `products.product_name`（`sales_order_lines.product_id` 経由） | text | 既存 | |
| F | 注文数量 | `sales_order_lines.quantity` | integer | 既存 | |
| G | 単位 | `sales_order_lines.order_unit` | text | 追加 | 選択肢 `order_unit`。製品マスタの単位とは別に、注文時の単位を持つ |
| H | pcs | `sales_order_lines.piece_qty` | integer | 追加 | 本数（= 数量 × 入数）。AQ列「本数」と同じもの |
| I | 請求・輸入関係の備考 | `sales_orders.billing_note` | text | 追加 | |
| J | 製品に関する備考 | `sales_order_lines.product_note` | text | 追加 | |
| K | 在庫確認 AWARD | `sales_order_lines.stock_check_status` | text | 追加・要確認 | 選択肢 `progress`（未／済／不要）。AWARD はメーカーと判断した |
| L | 受注日 | `sales_orders.order_date` | date | 既存 | |
| M | 受注方法 | `sales_orders.order_channel` | text | 追加 | 選択肢 `order_channel` |
| N | 請求書送付日 | `invoices.sent_date` | date | 追加 | |
| O | 送付方法 | `invoices.send_method` | text | 追加 | 選択肢 `invoice_send_method` |
| P | アラート +7日 | —（`invoices.sent_date + 7`） | date | 算出 | |
| Q | 期限 +14日 | `invoices.due_date` | date | 既存 | 初期値は送付日 + 14日（アプリで設定）。送付前は未確定なので NOT NULL を外す |
| R | 振込み名義 | `customers.transfer_name` | text | 追加 | 施設台帳の 26 列目 |
| S | 請求金額 | `invoices.amount` | numeric | 既存 | |
| T | 1回目 新規保留 | `invoices.payment_notified_date` | date | 追加・要確認 | 20日締めシートでは「1回目 入金通知日」。顧客からの入金連絡の日付と判断した |
| U | 2回目 入金確認日 | `payments.paid_date` | date | 既存 | |
| V | 発注日 | `purchase_orders.ordered_date` | date | 既存 | |
| W | 発注書番号 | `purchase_orders.po_no` | text | 既存 | |
| X | 初回 | `sales_orders.deal_type` | text | 追加 | 選択肢 `deal_type`（サンプル／初回取引） |
| Y | 箱 | `purchase_orders.box_status` | text | 追加・要確認 | 選択肢 `presence`（有／無）と判断した |
| Z | PL | `purchase_orders.packing_list_status` | text | 追加・要確認 | パッキングリストの有無と判断した |
| AA | 輸送業者 予約日 | `shipments.carrier_booked_date` | date | 追加 | |
| AB | 輸送業者 | `shipments.carrier` | text | 既存 | 選択肢 `carrier`（DHL／UPS／EMS／Fedex） |
| AC | 発送予定日 | `shipments.etd` | date | 既存 | |
| AD | 発送日（事務用） | `shipments.shipped_date` | date | 既存 | 20日締めシートでは「韓国発送日（輸送業者出発日基準）」 |
| AE | 配達予定日 | `shipments.scheduled_delivery_date` | date | 追加 | 既存の `eta`（到着予定）とは分ける。休診日などを確認した後の日付 |
| AF | 薬監書類 送付日 | `import_applications.applied_date` | date | 既存 | |
| AG | 厚生局の番号／オンライン申請番号 | `import_applications.mhlw_application_no` | text | 追加 | 既存の `application_no` は社内採番（UNIQUE NOT NULL）なので別の列にする |
| AH | 薬監書類 返送日 | `import_applications.confirmed_date` | date | 既存 | |
| AI | 輸送業者へ薬監提出 | `import_applications.carrier_submitted_date` | date | 追加 | |
| AJ | 運送状番号 AWB No. | `shipments.bl_awb_no` | text | 既存 | 直送の場合は追跡番号も兼ねる。`tracking_no` にも同じ値を入れる |
| AK | クリニック配達日（追跡） | `shipments.delivered_date` | date | 既存 | |
| AL | 配送に関する備考 | `shipments.note` | text | 追加 | 事務所経由で転送するときは、国内配送（`direction='domestic'`）を別に登録する |
| AM | （施設一覧 5 列目） | `customers.region` | text | 追加・要確認 | 選択肢 `region`（東／西）と判断した |
| AN | 入金確認日 +21日 | —（`payments.paid_date + 21`） | date | 算出 | |
| AO | 受注日 +21日 | —（`sales_orders.order_date + 21`） | date | 算出 | コメントは「入金+21」。基準日は要確認 |
| AP | AWARD | — | — | 要確認 | 用途が不明。確認するまで列は作らない |
| AQ | 本数 | `sales_order_lines.piece_qty` | integer | 追加 | H列と同じ |
| AR | 製品番号 | `products.product_code` | text | 既存 | 形式は `A-8-23-50` など |
| AS | payoneer 提出日 | `purchase_orders.payoneer_submitted_date` | date | 追加 | メーカーへの支払い申請日 |
| AT | 日付と状況 | `order_status_notes`（新規テーブル） | — | 追加 | 自由記述の経過メモ。1 件ずつ日付つきで記録する |

### 2.2 `見積` / `e-clinic見積`

- 見積番号のある行が見積の先頭行。見積番号が空の行は、直前の見積の明細行の続き。
- `e-clinic見積` は `見積` と同じ構成で、内容も重なっている（例：`見ec2510-1` が両方にある）。テーブルは 1 つにまとめ、顧客で絞り込む。

**`quotations`（見積ヘッダー）新規**

| 列 | Excel 項目 | カラム | 型 | 制約・備考 |
|---|---|---|---|---|
| A | 見積NO | `quotation_no` | text | NOT NULL UNIQUE（例：`見ec2510-1`, `見251014-03-4`） |
| B | 施設名 | `customer_id` | uuid | NOT NULL, FK → `customers`（サンプルでは空欄。移行時に補う） |
| C | 営業担当 | `sales_rep` | text | 選択肢 `sales_rep` |
| H | 見積依頼日 | `requested_date` | date | |
| I | 見積方法／見積送付方法 | `request_method` | text | 選択肢 `order_channel`（実データは LINE, FAX, MAIL, TEL, 訪問） |
| J | 見積送付日 | `sent_date` | date | |
| K | （見出しなし） | `note` | text | 実データは「単価見積」「見積変更」「小林さんがLINEで送付」 |
| L | 注文日 | `ordered_date` | date | 受注になった日 |
| — | — | `sales_order_id` | uuid | FK → `sales_orders`。受注に変わったときに設定 |

**`quotation_lines`（見積明細）新規**

| 列 | Excel 項目 | カラム | 型 | 制約・備考 |
|---|---|---|---|---|
| — | — | `quotation_id` | uuid | NOT NULL, FK → `quotations` |
| — | — | `line_no` | integer | NOT NULL, (`quotation_id`, `line_no`) UNIQUE |
| D / M | 商品名／製品番号 | `product_id` | uuid | NOT NULL, FK → `products`。M列の製品番号で紐づける |
| E | 注文数量 | `quantity` | integer | NOT NULL, > 0 |
| F | 単位 | `order_unit` | text | 選択肢 `order_unit` |
| G | （本数） | `piece_qty` | integer | ≥ 0 |
| — | — | `unit_price` | numeric | 見積単価。シートに列はないが、見積として必要 |
| M（e-clinic） | （備考） | `line_note` | text | e-clinic 側の M列は「1/下旬納品予定」などのメモ |

### 2.3 `リスト`（選択肢）→ `option_values` 新規

| 列 | `list_key` | 値 | 使う列 |
|---|---|---|---|
| A | `progress` | 未, 済, 不要 | `sales_order_lines.stock_check_status` |
| B | `presence` | 有, 無 | `purchase_orders.box_status` / `packing_list_status` |
| C | `region` | 東, 西 | `customers.region` |
| D | — | 済 | 用途不明のため登録しない（要確認） |
| E | `sales_rep` | 市山, 小林, 両方, 福田 | `sales_orders.sales_rep`, `quotations.sales_rep` |
| F | `necessity` | 要, 不要 | 薬監の要否と判断した（要確認） |
| G | `deal_type` | サンプル, 初回取引 | `sales_orders.deal_type` |
| H | `order_unit` | パウチ, 個, 箱, set, vial, 本, 数, 枚 | `sales_order_lines.order_unit`, `quotation_lines.order_unit` |
| I | `order_channel` | mail, fax, line, 小林M, 市山M, 電話, 不明, 訪問, インスタ, SMS小, オンライン面談, form, 市山SMS, 学会, 電話中野 | `sales_orders.order_channel`, `quotations.request_method` |
| J | `invoice_send_method` | mail, fax, 郵送, line市, line小, Bill one, paypal, 持参, line福, mail福, mail市, mail小 | `invoices.send_method` |
| K | `carrier` | DHL, UPS, EMS, Fedex | `shipments.carrier` |

決めたこと：

- `-`（ハイフン）は「未設定」の意味なので、選択肢には入れず **NULL** で保存する。
- 大文字・小文字の違い（`FAX` / `fax`、`LINE` / `line`、`MAIL` / `mail`）は、移行時に `リスト` の表記へそろえる。見積シートだけにある `TEL` は `電話` にそろえる。
- 選択肢はマスタ管理画面で追加・変更できるようにする。そのため CHECK 制約ではなくテーブルにする。保存時の値チェックはアプリで行う（`list_key` と `value` の 2 列を外部キーにすると、利用側の各テーブルに `list_key` 列が必要になり冗長になるため）。

### 2.4 `20日締め請求先`

施設ごとに、月締めでまとめて請求する状況を管理している。列の並びは `Sheet1` とほぼ同じ。

| 列 | Excel 項目 | DB テーブル.カラム | 区分 | 備考 |
|---|---|---|---|---|
| A | 記号 | `customers.customer_symbol` | 追加 | ⓔ, Lu, Ⓧ, xn-, xf-, Ⓓ, Pe, ec-, es- |
| B | 施設名 | `customers.clinic_name` | 既存 | |
| D | 商品名（「請求書（25年10月分）」） | `invoices.billing_month` | 追加 | 対象月の 1 日（例：`2025-10-01`） |
| E | 注文数量（「20日締め」「末締め」） | `customers.billing_cycle` = `'monthly'` + `customers.closing_day` | 追加 + 既存 | 20日締め → 20、末締め → 31（31 を月末として扱う） |
| L | 締め切り | `invoices.closing_date` | 追加 | 締め日 |
| M | 振込み名義 | `customers.transfer_name` | 追加 | |
| N | 請求金額 | `invoices.amount` | 既存 | |
| O | 1回目 入金通知日 | `invoices.payment_notified_date` | 追加 | |
| P | 入金確認日 | `payments.paid_date` | 既存 | |
| Q〜AD | 発注日〜AWB No. | `Sheet1` と同じ | — | 月締めの行では「-」（対象外） |
| X | 韓国発送日 | `shipments.shipped_date` | 既存 | |
| AE | クリニック配達予定日・完了日 | `shipments.scheduled_delivery_date` / `delivered_date` | 追加 + 既存 | セルの色で分けていたものを 2 列にする |

- 月締めの請求書は、`invoice_type = 'monthly'` の `invoices` 1 件に、締め期間内の受注明細を `invoice_lines` で複数ひもづける。`invoice_lines` は今の構造のままで足りる。
- 同じ顧客・同じ対象月の月締め請求は 1 件だけにする（部分 UNIQUE）。

---

## 3. 現行スキーマとの差分まとめ

| 対象 | 変更 | 理由 |
|---|---|---|
| `option_values` | **新規** | `リスト` シート |
| `quotations` / `quotation_lines` | **新規** | `見積` / `e-clinic見積` シート |
| `order_status_notes` | **新規** | `Sheet1!AT列`「日付と状況」 |
| `customers` | 列追加：`customer_symbol`, `region`, `transfer_name`, `billing_cycle` | 記号・地域・振込名義・締め区分 |
| `sales_orders` | 列追加：`sales_rep`, `order_channel`, `deal_type`, `billing_note` | D, M, X, I列 |
| `sales_order_lines` | 列追加：`order_unit`, `piece_qty`, `product_note`, `stock_check_status` | G, H/AQ, J, K列 |
| `invoices` | 列追加：`invoice_type`, `billing_month`, `closing_date`, `sent_date`, `send_method`, `payment_notified_date`, `document_url`<br>変更：`due_date` の NOT NULL を外す | 請求書送付の管理、月締め、請求書リンク |
| `purchase_orders` | 列追加：`box_status`, `packing_list_status`, `payoneer_submitted_date` | Y, Z, AS列 |
| `import_applications` | 列追加：`mhlw_application_no`, `carrier_submitted_date` | AG, AI列（薬監証明） |
| `shipments` | 列追加：`carrier_booked_date`, `scheduled_delivery_date`, `note`<br>変更：`direction` に `'direct'`（韓国 → クリニック直送）を追加し、`shipments_direction_reference` を作り直す | AA, AE, AL列と直送 |
| `v_order_management` | **新規ビュー** | `Sheet1` の 1 行を再現（P, AN, AO 列の計算も含む） |
| 監査・updated_at・RLS | 新規テーブル 4 つを対象に追加 | `create.sql` / `0002` のトリガー対象は固定の配列で、新しいテーブルが自動で入らないため |

### 3.1 直送（`direction = 'direct'`）が必要な理由

Excel では、発注後に **韓国から DHL／UPS／EMS／Fedex でクリニックへ直接送る** 流れが標準になっている。AWB No. で追跡し、そのまま「クリニック配達日」を記録している。
今の CHECK 制約では次のどちらかしか登録できない。

- `international`：`purchase_order_id` だけを持つ（受注・配送先なし）
- `domestic`：`sales_order_id` + `ship_to_id` だけを持つ（発注なし）

そのため直送を登録すると、国際輸送と国内配送の 2 件に分けて同じ AWB を二重に入れることになる。
`direct` は `purchase_order_id`・`sales_order_id`・`ship_to_id` の 3 つをすべて必須にする。直送の明細（`shipment_lines`）は発注明細（`purchase_order_line_id`）にひもづける（ロットは国内入庫を通らないため任意）。今の `shipment_lines_one_source` 制約のままで登録できる。

---

## 4. マイグレーションの方針

1. `create.sql` は書き換えない。適用済みの DB では再実行されず、新しい環境と既存の環境でスキーマが食い違うため。
2. `migration/0005_order_management_sheet.sql` を追加する。`npm run db:migrate` でファイル名順に適用される。
3. 列はすべて **NULL 可で追加** する（`billing_cycle` / `invoice_type` は既定値つき NOT NULL）。既存データとシードはそのまま通る。
4. 値の決まった列（`billing_cycle`, `invoice_type`, `direction`）だけ CHECK 制約にする。運用で増える選択肢は `option_values` で管理する。
5. 新規テーブルは既存と同じ共通列（`is_active`, `created_at`, `updated_at`, `created_by`, `updated_by`）を持たせ、updated_at トリガー・監査トリガー・RLS を設定する。
6. ロールバックは別ファイルにしない。ただし第 7 章に戻す手順を書く。

---

## 5. 適用順と依存関係

```
option_values（依存なし）
customers 列追加
sales_orders / sales_order_lines 列追加
invoices 列追加・制約（customers に依存）
purchase_orders / import_applications 列追加
shipments 制約の作り直し・列追加
quotations（customers, sales_orders に依存）→ quotation_lines（products に依存）
order_status_notes（sales_orders に依存）
インデックス
トリガー・RLS
v_order_management（上のすべてに依存するため最後）
option_values の初期データ
```

---

## 6. `migration/0005_order_management_sheet.sql`（案）

```sql
-- オーダー管理表（spec/オーダー管理表項目のみ.xlsx）に合わせた拡張
-- ・選択肢マスタ（リスト）
-- ・見積（見積 / e-clinic見積）
-- ・受注〜配達の運用列（Sheet1 / 20日締め請求先）
-- ・韓国→クリニック直送（shipments.direction = 'direct'）
BEGIN;

-- =========================================================
-- 1. 選択肢マスタ（リストシート）
-- =========================================================
CREATE TABLE IF NOT EXISTS option_values (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    list_key text NOT NULL,
    value text NOT NULL,
    sort_order integer NOT NULL DEFAULT 0,
    note text,
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    created_by uuid,
    updated_by uuid,
    CONSTRAINT option_values_list_key_value_unique UNIQUE (list_key, value),
    CONSTRAINT option_values_value_not_blank CHECK (btrim(value) <> '' AND value <> '-')
);

-- =========================================================
-- 2. 顧客（記号・地域・振込名義・締め区分）
-- =========================================================
ALTER TABLE customers ADD COLUMN IF NOT EXISTS customer_symbol text;
ALTER TABLE customers ADD COLUMN IF NOT EXISTS region text;
ALTER TABLE customers ADD COLUMN IF NOT EXISTS transfer_name text;
ALTER TABLE customers ADD COLUMN IF NOT EXISTS billing_cycle text NOT NULL DEFAULT 'per_order';

ALTER TABLE customers
    ADD CONSTRAINT customers_billing_cycle_check
    CHECK (billing_cycle IN ('per_order', 'monthly'));

-- 月締めの顧客は締め日が必須（末締め = 31）
ALTER TABLE customers
    ADD CONSTRAINT customers_monthly_requires_closing_day
    CHECK (billing_cycle <> 'monthly' OR closing_day IS NOT NULL);

CREATE UNIQUE INDEX IF NOT EXISTS customers_customer_symbol_unique
    ON customers (customer_symbol)
    WHERE customer_symbol IS NOT NULL AND is_active;

-- =========================================================
-- 3. 受注・受注明細
-- =========================================================
ALTER TABLE sales_orders ADD COLUMN IF NOT EXISTS sales_rep text;       -- D 営業担当
ALTER TABLE sales_orders ADD COLUMN IF NOT EXISTS order_channel text;   -- M 受注方法
ALTER TABLE sales_orders ADD COLUMN IF NOT EXISTS deal_type text;       -- X 初回
ALTER TABLE sales_orders ADD COLUMN IF NOT EXISTS billing_note text;    -- I 請求・輸入関係の備考

ALTER TABLE sales_order_lines ADD COLUMN IF NOT EXISTS order_unit text;          -- G 単位
ALTER TABLE sales_order_lines ADD COLUMN IF NOT EXISTS piece_qty integer;        -- H pcs / AQ 本数
ALTER TABLE sales_order_lines ADD COLUMN IF NOT EXISTS product_note text;        -- J 製品に関する備考
ALTER TABLE sales_order_lines ADD COLUMN IF NOT EXISTS stock_check_status text;  -- K 在庫確認 AWARD

ALTER TABLE sales_order_lines
    ADD CONSTRAINT sales_order_lines_piece_qty_check CHECK (piece_qty >= 0);

-- =========================================================
-- 4. 請求（送付管理・月締め・請求書リンク）
-- =========================================================
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS invoice_type text NOT NULL DEFAULT 'per_order';
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS billing_month date;            -- 請求書（25年10月分）
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS closing_date date;             -- 締め切り
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS sent_date date;                -- N 請求書送付日
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS send_method text;              -- O 送付方法
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS payment_notified_date date;    -- T 1回目入金通知日
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS document_url text;             -- A 請求書へのリンク

-- 送付前は期限（送付日 + 14日）が決まらない
ALTER TABLE invoices ALTER COLUMN due_date DROP NOT NULL;

ALTER TABLE invoices
    ADD CONSTRAINT invoices_invoice_type_check
    CHECK (invoice_type IN ('per_order', 'monthly'));

ALTER TABLE invoices
    ADD CONSTRAINT invoices_monthly_requires_billing_month
    CHECK (invoice_type <> 'monthly' OR billing_month IS NOT NULL);

ALTER TABLE invoices
    ADD CONSTRAINT invoices_billing_month_is_first_day
    CHECK (billing_month IS NULL OR billing_month = date_trunc('month', billing_month)::date);

CREATE UNIQUE INDEX IF NOT EXISTS invoices_monthly_unique_per_customer
    ON invoices (customer_id, billing_month)
    WHERE invoice_type = 'monthly' AND is_active;

-- =========================================================
-- 5. 発注・輸入申請（薬監）
-- =========================================================
ALTER TABLE purchase_orders ADD COLUMN IF NOT EXISTS box_status text;               -- Y 箱
ALTER TABLE purchase_orders ADD COLUMN IF NOT EXISTS packing_list_status text;      -- Z PL
ALTER TABLE purchase_orders ADD COLUMN IF NOT EXISTS payoneer_submitted_date date;  -- AS payoneer 提出日

ALTER TABLE import_applications ADD COLUMN IF NOT EXISTS mhlw_application_no text;     -- AG 厚生局オンライン申請番号
ALTER TABLE import_applications ADD COLUMN IF NOT EXISTS carrier_submitted_date date;  -- AI 輸送業者へ薬監提出

-- =========================================================
-- 6. 輸送（直送の追加と運用列）
-- =========================================================
ALTER TABLE shipments ADD COLUMN IF NOT EXISTS carrier_booked_date date;       -- AA 輸送業者予約日
ALTER TABLE shipments ADD COLUMN IF NOT EXISTS scheduled_delivery_date date;   -- AE 配達予定日
ALTER TABLE shipments ADD COLUMN IF NOT EXISTS note text;                      -- AL 配送に関する備考

-- create.sql のインライン CHECK は自動命名 shipments_direction_check
ALTER TABLE shipments DROP CONSTRAINT IF EXISTS shipments_direction_check;
ALTER TABLE shipments DROP CONSTRAINT IF EXISTS shipments_direction_reference;

ALTER TABLE shipments
    ADD CONSTRAINT shipments_direction_check
    CHECK (direction IN ('domestic', 'international', 'direct'));

ALTER TABLE shipments
    ADD CONSTRAINT shipments_direction_reference CHECK (
        (direction = 'domestic'
            AND sales_order_id IS NOT NULL
            AND ship_to_id IS NOT NULL
            AND purchase_order_id IS NULL)
        OR
        (direction = 'international'
            AND purchase_order_id IS NOT NULL
            AND sales_order_id IS NULL
            AND ship_to_id IS NULL)
        OR
        -- 韓国メーカーからクリニックへ国際宅配で直送
        (direction = 'direct'
            AND purchase_order_id IS NOT NULL
            AND sales_order_id IS NOT NULL
            AND ship_to_id IS NOT NULL)
    );

-- =========================================================
-- 7. 見積
-- =========================================================
CREATE TABLE IF NOT EXISTS quotations (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    quotation_no text NOT NULL UNIQUE,
    customer_id uuid NOT NULL REFERENCES customers(id),
    sales_rep text,
    requested_date date,
    request_method text,
    sent_date date,
    ordered_date date,
    sales_order_id uuid REFERENCES sales_orders(id),
    note text,
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    created_by uuid,
    updated_by uuid,
    CONSTRAINT quotations_sent_after_requested
        CHECK (sent_date IS NULL OR requested_date IS NULL OR sent_date >= requested_date)
);

CREATE TABLE IF NOT EXISTS quotation_lines (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    quotation_id uuid NOT NULL REFERENCES quotations(id),
    line_no integer NOT NULL CHECK (line_no > 0),
    product_id uuid NOT NULL REFERENCES products(id),
    quantity integer NOT NULL CHECK (quantity > 0),
    order_unit text,
    piece_qty integer CHECK (piece_qty >= 0),
    unit_price numeric CHECK (unit_price >= 0),
    currency char(3) NOT NULL DEFAULT 'JPY' CHECK (currency ~ '^[A-Z]{3}$'),
    line_note text,
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    created_by uuid,
    updated_by uuid,
    CONSTRAINT quotation_lines_quotation_line_no_unique UNIQUE (quotation_id, line_no)
);

-- =========================================================
-- 8. 受注の経過メモ（Sheet1 AT「日付と状況」）
-- =========================================================
CREATE TABLE IF NOT EXISTS order_status_notes (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    sales_order_id uuid NOT NULL REFERENCES sales_orders(id),
    noted_on date NOT NULL DEFAULT current_date,
    content text NOT NULL CHECK (btrim(content) <> ''),
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    created_by uuid,
    updated_by uuid
);

-- =========================================================
-- 9. インデックス
-- =========================================================
CREATE INDEX IF NOT EXISTS option_values_list_key_idx ON option_values (list_key, sort_order);
CREATE INDEX IF NOT EXISTS quotations_customer_id_idx ON quotations (customer_id);
CREATE INDEX IF NOT EXISTS quotations_sales_order_id_idx ON quotations (sales_order_id);
CREATE INDEX IF NOT EXISTS quotation_lines_quotation_id_idx ON quotation_lines (quotation_id);
CREATE INDEX IF NOT EXISTS quotation_lines_product_id_idx ON quotation_lines (product_id);
CREATE INDEX IF NOT EXISTS order_status_notes_sales_order_id_idx ON order_status_notes (sales_order_id, noted_on);
CREATE INDEX IF NOT EXISTS invoice_lines_sales_order_line_id_idx ON invoice_lines (sales_order_line_id);
CREATE INDEX IF NOT EXISTS purchase_order_lines_sales_order_line_id_idx ON purchase_order_lines (sales_order_line_id);

-- =========================================================
-- 10. updated_at / 監査 / RLS（新規テーブル）
-- =========================================================
DO $$
DECLARE
    table_name text;
BEGIN
    FOREACH table_name IN ARRAY ARRAY[
        'option_values',
        'quotations',
        'quotation_lines',
        'order_status_notes'
    ]
    LOOP
        EXECUTE format('DROP TRIGGER IF EXISTS %I ON %I', table_name || '_set_updated_at', table_name);
        EXECUTE format(
            'CREATE TRIGGER %I BEFORE UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION set_updated_at()',
            table_name || '_set_updated_at',
            table_name
        );
        EXECUTE format('DROP TRIGGER IF EXISTS %I ON %I', table_name || '_audit_row_change', table_name);
        EXECUTE format(
            'CREATE TRIGGER %I AFTER INSERT OR UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION audit_row_change()',
            table_name || '_audit_row_change',
            table_name
        );
        EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', table_name);
    END LOOP;
END;
$$;

-- =========================================================
-- 11. オーダー管理表ビュー（Sheet1 の 1 行 = 受注明細 1 件）
-- =========================================================
CREATE OR REPLACE VIEW v_order_management
WITH (security_invoker = true) AS
SELECT
    sol.id                          AS sales_order_line_id,
    so.id                           AS sales_order_id,
    inv.invoice_no,                                   -- A
    inv.document_url                AS invoice_url,   -- A（リンク）
    c.customer_symbol,                                -- B
    c.clinic_name,                                    -- C
    so.sales_rep,                                     -- D
    p.product_name,                                   -- E
    sol.quantity,                                     -- F
    sol.order_unit,                                   -- G
    sol.piece_qty,                                    -- H / AQ
    so.billing_note,                                  -- I
    sol.product_note,                                 -- J
    sol.stock_check_status,                           -- K
    so.order_date,                                    -- L
    so.order_channel,                                 -- M
    inv.sent_date                   AS invoice_sent_date,    -- N
    inv.send_method                 AS invoice_send_method,  -- O
    inv.sent_date + 7               AS payment_alert_date,   -- P
    inv.due_date,                                     -- Q
    c.transfer_name,                                  -- R
    inv.amount                      AS invoice_amount,       -- S
    inv.payment_notified_date,                        -- T
    pay.paid_date,                                    -- U
    po.ordered_date                 AS po_ordered_date,      -- V
    po.po_no,                                         -- W
    so.deal_type,                                     -- X
    po.box_status,                                    -- Y
    po.packing_list_status,                           -- Z
    sh.carrier_booked_date,                           -- AA
    sh.carrier,                                       -- AB
    sh.etd                          AS scheduled_ship_date,  -- AC
    sh.shipped_date,                                  -- AD
    sh.scheduled_delivery_date,                       -- AE
    ia.applied_date                 AS import_docs_sent_date,     -- AF
    ia.mhlw_application_no,                           -- AG
    ia.confirmed_date               AS import_docs_returned_date, -- AH
    ia.carrier_submitted_date,                        -- AI
    sh.bl_awb_no,                                     -- AJ
    sh.delivered_date,                                -- AK
    sh.note                         AS shipping_note,        -- AL
    c.region,                                         -- AM
    pay.paid_date + 21              AS paid_plus_21_date,    -- AN
    so.order_date + 21              AS order_plus_21_date,   -- AO
    p.product_code,                                   -- AR
    po.payoneer_submitted_date,                       -- AS
    notes.status_notes                                -- AT
FROM sales_order_lines sol
JOIN sales_orders so ON so.id = sol.sales_order_id
JOIN customers c     ON c.id = so.customer_id
JOIN products p      ON p.id = sol.product_id
LEFT JOIN LATERAL (
    SELECT i.*
    FROM invoice_lines il
    JOIN invoices i ON i.id = il.invoice_id
    WHERE il.sales_order_line_id = sol.id AND il.is_active AND i.is_active
    ORDER BY i.invoice_date DESC, i.created_at DESC
    LIMIT 1
) inv ON true
LEFT JOIN LATERAL (
    SELECT max(pm.paid_date) AS paid_date
    FROM payments pm
    WHERE pm.invoice_id = inv.id AND pm.is_active
) pay ON true
LEFT JOIN LATERAL (
    SELECT o.*
    FROM purchase_order_lines pol
    JOIN purchase_orders o ON o.id = pol.purchase_order_id
    WHERE pol.sales_order_line_id = sol.id AND pol.is_active AND o.is_active
    ORDER BY o.ordered_date DESC, o.created_at DESC
    LIMIT 1
) po ON true
LEFT JOIN LATERAL (
    SELECT s.*
    FROM shipments s
    WHERE s.purchase_order_id = po.id
      AND s.direction IN ('direct', 'international')
      AND s.is_active
    ORDER BY (s.direction = 'direct') DESC, s.created_at DESC
    LIMIT 1
) sh ON true
LEFT JOIN LATERAL (
    SELECT a.*
    FROM import_applications a
    WHERE a.purchase_order_id = po.id AND a.is_active
    ORDER BY a.created_at DESC
    LIMIT 1
) ia ON true
LEFT JOIN LATERAL (
    SELECT string_agg(to_char(n.noted_on, 'MM/DD') || ' ' || n.content, E'\n' ORDER BY n.noted_on, n.created_at)
           AS status_notes
    FROM order_status_notes n
    WHERE n.sales_order_id = so.id AND n.is_active
) notes ON true
WHERE sol.is_active AND so.is_active;

-- =========================================================
-- 12. 選択肢の初期データ（リストシート）
-- =========================================================
INSERT INTO option_values (list_key, value, sort_order)
SELECT v.list_key, v.value, v.sort_order
FROM (VALUES
    ('progress', '未', 1), ('progress', '済', 2), ('progress', '不要', 3),
    ('presence', '有', 1), ('presence', '無', 2),
    ('region', '東', 1), ('region', '西', 2),
    ('sales_rep', '市山', 1), ('sales_rep', '小林', 2), ('sales_rep', '両方', 3), ('sales_rep', '福田', 4),
    ('necessity', '要', 1), ('necessity', '不要', 2),
    ('deal_type', 'サンプル', 1), ('deal_type', '初回取引', 2),
    ('order_unit', 'パウチ', 1), ('order_unit', '個', 2), ('order_unit', '箱', 3), ('order_unit', 'set', 4),
    ('order_unit', 'vial', 5), ('order_unit', '本', 6), ('order_unit', '数', 7), ('order_unit', '枚', 8),
    ('order_channel', 'mail', 1), ('order_channel', 'fax', 2), ('order_channel', 'line', 3),
    ('order_channel', '小林M', 4), ('order_channel', '市山M', 5), ('order_channel', '電話', 6),
    ('order_channel', '不明', 7), ('order_channel', '訪問', 8), ('order_channel', 'インスタ', 9),
    ('order_channel', 'SMS小', 10), ('order_channel', 'オンライン面談', 11), ('order_channel', 'form', 12),
    ('order_channel', '市山SMS', 13), ('order_channel', '学会', 14), ('order_channel', '電話中野', 15),
    ('invoice_send_method', 'mail', 1), ('invoice_send_method', 'fax', 2), ('invoice_send_method', '郵送', 3),
    ('invoice_send_method', 'line市', 4), ('invoice_send_method', 'line小', 5), ('invoice_send_method', 'Bill one', 6),
    ('invoice_send_method', 'paypal', 7), ('invoice_send_method', '持参', 8), ('invoice_send_method', 'line福', 9),
    ('invoice_send_method', 'mail福', 10), ('invoice_send_method', 'mail市', 11), ('invoice_send_method', 'mail小', 12),
    ('carrier', 'DHL', 1), ('carrier', 'UPS', 2), ('carrier', 'EMS', 3), ('carrier', 'Fedex', 4)
) AS v(list_key, value, sort_order)
ON CONFLICT (list_key, value) DO NOTHING;

COMMIT;
```

注意点：

- `ADD CONSTRAINT` には `IF NOT EXISTS` が使えない。このファイルは `schema_migrations` で 1 回だけ適用される前提にする。途中で失敗しても `BEGIN/COMMIT` で全体が戻る。
- `security_invoker`（ビューを呼び出したユーザーの権限で RLS を効かせる設定）は PostgreSQL 15 以上で使える。Supabase は 15 以上なので問題ない。
- `CREATE OR REPLACE VIEW` は列の順番や型を後から変えられない。ビューを変えるときは次のマイグレーションで `DROP VIEW` してから作り直す。
- `migration/README.md` に `0005_order_management_sheet.sql` の 1 行説明を追加する。

---

## 7. 戻す手順（必要なときだけ手作業で実行）

```sql
BEGIN;
DROP VIEW IF EXISTS v_order_management;
DROP TABLE IF EXISTS order_status_notes, quotation_lines, quotations, option_values;
-- direct のデータが残っていると元の制約に戻せないので、先に移すか消す
ALTER TABLE shipments DROP CONSTRAINT shipments_direction_reference;
ALTER TABLE shipments DROP CONSTRAINT shipments_direction_check;
ALTER TABLE shipments ADD CONSTRAINT shipments_direction_check CHECK (direction IN ('domestic', 'international'));
-- shipments_direction_reference は create.sql の定義で作り直す
-- 追加した列は DROP COLUMN IF EXISTS で削除する
-- invoices.due_date の NOT NULL は、NULL の行を埋めてから SET NOT NULL
DELETE FROM schema_migrations WHERE version = '0005_order_management_sheet.sql';
COMMIT;
```

---

## 8. アプリ側で合わせて直す箇所

| ファイル | 対応 |
|---|---|
| [src/server/domain/entities/status.ts](../src/server/domain/entities/status.ts) | 輸送区分に `DIRECT: 'direct'`、表示名 `direct: '直送（国際宅配）'` を追加 |
| [src/frontend/types/api.ts](../src/frontend/types/api.ts) | `direction` の型に `'direct'` を追加（185, 207 行目付近） |
| [src/server/repository/pg-shipment.repository.ts](../src/server/repository/pg-shipment.repository.ts) | 新しい列の読み書き。番号の接頭辞（246 行目付近）に direct 用（例：`dr`）を追加。国際輸送の検索（225 行目付近）を `direction in ('international','direct')` にする |
| [src/server/service/sales-order.service.ts](../src/server/service/sales-order.service.ts) | 118〜149 行目付近の international / domestic の振り分けに direct を加える。direct の配達日をクリニック納品日として扱う |
| [src/frontend/pages/OrderDetailPage.tsx](../src/frontend/pages/OrderDetailPage.tsx) | 360 行目付近の区分表示を 3 種類にする |
| [src/server/repository/pg-invoice.repository.ts](../src/server/repository/pg-invoice.repository.ts) | `due_date` が NULL の場合への対応。送付日・送付方法・入金通知日・月締めの列 |
| [src/server/repository/pg-import-application.repository.ts](../src/server/repository/pg-import-application.repository.ts) | `mhlw_application_no`, `carrier_submitted_date` の読み書き |
| [src/server/repository/pg-sales-order.repository.ts](../src/server/repository/pg-sales-order.repository.ts) | 営業担当・受注方法・取引区分・備考・明細の単位・本数・在庫確認の読み書き |
| [src/server/domain/entities/master-table.definitions.ts](../src/server/domain/entities/master-table.definitions.ts) | マスタ管理に「選択肢」（`option_values`）タブを追加し、`customers` の新しい列の日本語名を追加。業務データに `quotations`, `quotation_lines`, `order_status_notes` を追加 |
| [spec/master.md](master.md) | 5.1 のマスタ一覧に `option_values` を追加（9 タブになる） |
| 新規：見積 API・画面 | 見積の登録・一覧、見積から受注への変換（`quotations.sales_order_id` を設定） |
| 新規：オーダー管理表画面 | `v_order_management` を一覧表示する（Excel の Sheet1 の代わり） |
| [migration/products-seed.sql](../migration/products-seed.sql) | 変更は不要（新しい列はすべて NULL 可か既定値つき）。直送のサンプルが必要なら追加する |

---

## 9. Excel データの移行（別スクリプト）

マイグレーションとは分けて `scripts/import-order-sheet.ts`（新規）で取り込む。

1. **顧客**：施設台帳（外部ブック）から `customers` を作成・更新する。`記号`、地域（5 列目）、振込名義（26 列目）、締め区分を入れる。
2. **選択肢**：0005 で投入済み。表記ゆれを直す（`FAX`→`fax`、`LINE`→`line`、`MAIL`→`mail`、`TEL`→`電話`）。
3. **製品**：見積の `M列` や Sheet1 の `AR列`（製品番号）で `products.product_code` に紐づける。商品名は改行を含むため、名前での一致には使わない。
4. **見積**：見積番号のある行でヘッダーを作り、続く空番号の行を明細にする。`見積` と `e-clinic見積` で同じ番号があれば 1 件にまとめる。
5. **受注〜配達**：Sheet1 の 1 行を、受注明細・請求・発注・輸入申請・輸送に分けて登録する。同じ請求書番号の行は 1 つの受注・請求にまとめる。
6. **値の扱い**：`-` は NULL。日付の `?` は NULL にして、`order_status_notes` に「発送日未確定」などと記録する。
7. 取り込み後、`v_order_management` を Excel と並べて件数と金額の合計を照合する。

---

## 10. 要確認事項

2026-11-27 確認済み：下の表の「仮の扱い」で確定し、`migration/0005_order_management_sheet.sql` を作成した。

| No. | 内容 | 仮の扱い |
|---|---|---|
| 1 | `Sheet1!B列`（見出しなし）は施設の「記号」か | `customers.customer_symbol` |
| 2 | `Sheet1!AM列`（施設一覧の 5 列目）は何か。地域（東／西）か | `customers.region` |
| 3 | `Sheet1!AP列`「AWARD」の用途 | 列を作らない |
| 4 | `K列`「在庫確認 AWARD」の値は 未／済／不要 か | `stock_check_status`（選択肢 `progress`） |
| 5 | `Y列`「箱」・`Z列`「PL」は有無か、数量・番号か | 有／無の文字列 |
| 6 | `T列`「1回目 新規保留」は入金通知日か。新規顧客の前払い保留（入金まで出荷しない）を別のフラグで持つ必要があるか | `invoices.payment_notified_date` のみ |
| 7 | `AO列`「受注日 +21日」の基準は受注日か入金日か（コメントは「入金+21」） | 受注日 + 21 |
| 8 | `リスト!D列`（済）、`F列`（要／不要）の用途 | D は登録しない、F は `necessity` として登録だけする |
| 9 | 営業担当の「両方」、送付方法の「line市」「mail小」のように、方法と担当者が 1 つの値に混ざっている。分けて持つか | 分けずに Excel の値のまま |
| 10 | 営業担当を選択肢ではなく、ユーザー（社員）マスタにひもづけるか | 選択肢（文字列） |
| 11 | 直送のときも、事務所経由で転送するときのように国内配送を別に登録する運用でよいか | 転送のときだけ `domestic` を追加で登録 |
| 12 | 見積に単価を持たせるか（シートには単価の列がない） | `unit_price` を NULL 可で持つ |
