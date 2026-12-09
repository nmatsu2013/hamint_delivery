# マスタ管理・編集画面 詳細仕様

作成日：2026-11-25  
状態：実装用仕様

## 1. 目的

ログイン後の画面上部メニューの一番右に「マスタ管理」を追加し、Supabase PostgreSQLに保存されているマスタテーブルのデータを確認・編集できるようにする。

この画面では顧客、配送先、仕入先、仕入先担当者、製品、仕入価格、輸入費用、顧客別価格の8マスタを編集できる。業務データと監査ログは編集対象にしない。

## 2. 対象範囲

### 2.1 対象

- 上部メニューへの「マスタ管理」の追加
- `/master`での8マスタ一覧表示
- タブによるマスタテーブルの切り替え
- レコード一覧、件数、カラム値の表示
- キーワード検索、有効状態による絞り込み、並び替え、ページング
- 1レコードの全項目を確認できる詳細表示
- 外部キーの参照先名称の補助表示
- 一覧行の編集ボタンと編集フォーム
- マスタレコードの更新と監査ログ記録
- 既存の簡易ログインによる認証

### 2.2 対象外

- レコードの新規登録、削除
- テーブルやカラムの追加・変更・削除
- 任意SQLの入力・実行
- CSVのインポート・エクスポート
- ロール別の表示・操作制御
- 監査ログの変更・削除

編集機能を後から追加する場合も、本画面の参照APIへ更新処理を混在させず、テーブルごとの業務ルールを持つ専用APIとして別途設計すること。

## 3. メニュー・ルーティング

### 3.1 上部メニュー

`src/frontend/components/layouts/Header.tsx`の`NAV_ITEMS`にある既存の「顧客・製品」を、次の項目へ変更する。

```ts
{ to: '/master', label: 'マスタ管理' }
```

- `NAV_ITEMS`内の一番右に配置する。
- 「＋ 新規受注」、ログインユーザー名、ログアウトボタンの配置は変更しない。
- `/master`配下を表示している間は、既存の`NavLink`と同様にアクティブ表示にする。
- 既存URLとの互換性を保つため、パスは`/master`のままとする。

### 3.2 画面ルート

| パス | 画面 | 認証 |
|---|---|---|
| `/master` | マスタ管理・テーブル参照画面 | 必須 |

- 未ログイン時は既存の`ProtectedRoute`により`/login`へ遷移する。
- ロールによる認可は行わない。
- URLクエリで選択状態を保持する。

例：

```text
/master?table=customers&page=1&pageSize=50&sort=customer_code&order=asc&q=さくら
```

- `table`がない場合、または許可されていない値の場合は`customers`を選択する。
- ブラウザの戻る・進むで、選択テーブル、検索条件、ページが復元されること。

## 4. 画面構成

### 4.1 全体レイアウト

既存の`/orders`を基準に、フォントサイズ、左右余白、カードの角丸、罫線、色、ボタンの高さを揃える。

画面は上から次の順で構成する。

1. ページヘッダー
2. テーブル選択・検索ツールバー
3. 選択中テーブルの説明と件数
4. データテーブル
5. ページャー
6. レコード詳細ドロワー（行を選択したときのみ）

### 4.2 ページヘッダー

| 項目 | 表示内容 |
|---|---|
| タイトル | マスタ管理 |
| 説明 | 登録されているマスタ・業務データ・監査ログを確認します。 |
| 日付 | 表示しない |

既存の`PageHeader`を利用し、`showDate={false}`とする。

### 4.3 テーブル選択

分類セレクトとテーブルセレクトは使用しない。画面上部に次の8タブを横並びで表示する。

1. 顧客
2. 配送先
3. 仕入先
4. 仕入先担当者
5. 製品
6. 仕入価格
7. 輸入費用
8. 顧客別価格

選択中タブを強調表示する。タブ変更時は検索・絞り込み・並び順を初期化し、ページを1へ戻す。画面幅に収まらない場合はタブ領域だけを横スクロール可能にする。

### 4.4 検索・絞り込みツールバー

テーブル選択の右側に次を配置する。

| UI | 仕様 |
|---|---|
| 検索テキスト | 文字列・UUID・コード・名称・日付を部分一致検索する。プレースホルダーは「このテーブルを検索」。 |
| 有効状態 | `is_active`を持つテーブルだけ表示する。選択肢は「すべて」「有効」「無効」。初期値は「すべて」。 |
| 1ページ件数 | 25、50、100。初期値50。 |
| リセット | 検索、絞り込み、並び順を初期状態へ戻す。 |

- 検索は入力から300msのデバウンス後に実行する。
- 条件変更時はページを1へ戻す。
- 検索中も前回データを維持し、テーブル全体を点滅させない。
- 検索対象はサーバーのテーブル定義で許可したカラムだけとする。

### 4.5 テーブル情報

データテーブルの上に次を表示する。

- 日本語テーブル名
- 物理テーブル名（等幅フォント）
- テーブルの用途説明
- `全N件`または検索中の`N件`
- 読み取り専用であることを示す「参照のみ」バッジ

### 4.6 データテーブル

- ヘッダー行は横スクロール時も上部に固定する。
- カラムが画面幅を超える場合は、ページ全体ではなくテーブル領域だけを横スクロールさせる。
- 先頭列に「詳細」「編集」ボタンを置く。
- 初期一覧では業務上重要なカラムを優先して表示し、監査系の共通カラムは右側へ置く。
- 長文は1行で省略し、`…`を表示する。全文は詳細ドロワーで確認する。
- UUIDは等幅フォントで先頭8文字を表示し、ホバーまたは詳細ドロワーで全文を確認できるようにする。
- UUIDにはコピーボタンを付ける。
- `null`は`—`、空文字は`（空）`と表示して区別する。
- booleanは`true/false`ではなく、通常項目は`はい/いいえ`、`is_active`は`有効/無効`と表示する。
- dateは`YYYY/MM/DD`、timestamptzは日本時間の`YYYY/MM/DD HH:mm:ss`で表示する。
- numericは3桁区切りで表示する。通貨カラムがある場合は通貨コードを併記する。
- JSONは一覧で`JSON`バッジだけを表示し、詳細ドロワーで整形表示する。
- 行全体をクリックしても詳細を開ける。行内テキストの選択やコピーボタン操作では開かないこと。

### 4.7 並び替え

- 並び替え可能なカラムのヘッダーには矢印を表示する。
- ヘッダークリックで`昇順 → 降順 → テーブル既定順`と切り替える。
- 一度に指定できる並び順は1カラムだけとする。
- サーバーの許可リストにないカラムは並び替えに使用できない。
- テーブルごとの既定順は第5章の一覧に従う。

### 4.8 ページング

- 表示形式は`全N件中 X〜Y件`、`前へ`、`ページ番号 / 総ページ数`、`次へ`とする。
- 0件の場合は`0件`と表示し、前後ボタンを無効化する。
- 最終ページで削除等により0件になった場合を考慮し、存在する最終ページへ補正できる設計にする。ただし初期リリースは読み取り専用のため通常は発生しない。

### 4.9 レコード詳細ドロワー

「詳細」または行クリックで画面右側から開く。

- タイトル：`日本語テーブル名の詳細`
- サブタイトル：レコードの代表値。代表値がない場合はID。
- 選択レコードの全カラムを、`日本語名 / 物理名 / 値`の3列で表示する。
- 外部キーはUUIDと参照先の業務名を両方表示する。
- JSONは2スペースインデントで整形し、キー順を変更しない。
- `old_data`と`new_data`は「変更前」「変更後」として別ブロックに表示する。
- Escキー、閉じるボタン、ドロワー外クリックで閉じる。
- データ変更ボタンは置かない。

### 4.10 編集ドロワー

一覧の「編集」ボタンから開く。DBカラムの型に応じて文字列、複数行文字列、数値、日付、チェックボックスを表示する。ID、作成・更新日時、作成者・更新者は編集できない。必須項目を空にして保存できない。保存成功後は一覧を再取得し、「マスタを更新しました」と表示する。DB制約違反や重複はフォーム内にエラー表示し、入力内容を保持する。

## 5. 対象テーブル一覧

`migration/create.sql`と`migration/0002_spec_detail.sql`を物理スキーマの正とする。新しいマイグレーションでテーブルやカラムが追加されても、自動的に公開してはならず、サーバー側の許可リストへ明示的に追加する。

### 5.1 マスタ

| 表示名 | 物理名 | 一覧の主要カラム | 既定順 |
|---|---|---|---|
| 顧客 | `customers` | customer_code, clinic_name, clinic_name_kana, tel, email, closing_day, payment_terms, is_active | customer_code ASC |
| 配送先 | `customer_addresses` | customer_id, ship_to_name, postal_code, address, recipient, tel, is_default, is_active | created_at DESC |
| 仕入先 | `suppliers` | supplier_code, supplier_name, supplier_name_kr, supplier_name_en, country, currency, is_active | supplier_code ASC |
| 仕入先担当者 | `supplier_contacts` | supplier_id, contact_name, department, title, email, tel, is_primary, is_active | created_at DESC |
| 製品 | `products` | product_code, product_name, model_no, supplier_id, category, material, pack_qty, unit, is_active | product_code ASC |
| 仕入価格 | `supplier_prices` | product_id, unit_cost, currency, valid_from, valid_to, is_active | valid_from DESC |
| 輸入費用 | `import_fees` | product_id, fee_type, amount, rate, currency, valid_from, valid_to, is_active | valid_from DESC |
| 顧客別価格 | `customer_prices` | customer_id, product_id, unit_price, currency, tax_type, valid_from, valid_to, is_active | valid_from DESC |

### 5.2 業務データ

| 表示名 | 物理名 | 一覧の主要カラム | 既定順 |
|---|---|---|---|
| 受注 | `sales_orders` | order_no, order_date, customer_id, requested_date, status, total_amount, currency, is_active | order_date DESC, created_at DESC |
| 受注明細 | `sales_order_lines` | sales_order_id, product_id, quantity, unit_price, currency, line_status, is_active | created_at DESC |
| 発注 | `purchase_orders` | po_no, supplier_id, ordered_date, promised_date, total_amount, currency, status, is_active | ordered_date DESC, created_at DESC |
| 発注明細 | `purchase_order_lines` | purchase_order_id, product_id, quantity, unit_cost, sales_order_line_id, received_date, good_qty, defect_qty, is_active | created_at DESC |
| 請求 | `invoices` | invoice_no, customer_id, invoice_date, due_date, amount, currency, status, is_active | invoice_date DESC |
| 請求明細 | `invoice_lines` | invoice_id, sales_order_line_id, shipment_line_id, amount, currency, is_active | created_at DESC |
| 入金 | `payments` | invoice_id, paid_date, paid_amount, currency, method, fee, is_active | paid_date DESC |
| 輸入申請 | `import_applications` | application_no, purchase_order_id, application_type, applied_date, status, confirmed_date, declaration_no, is_active | created_at DESC |
| 輸入書類 | `import_documents` | application_id, document_name, file_path, submitted_date, is_active | created_at DESC |
| 配送・輸送 | `shipments` | shipment_no, direction, sales_order_id, purchase_order_id, shipped_date, delivered_date, carrier, status, is_active | created_at DESC |
| 配送・輸送明細 | `shipment_lines` | shipment_id, sales_order_line_id, purchase_order_line_id, lot_id, quantity, is_active | created_at DESC |
| ロット | `lots` | product_id, lot_no, expiry_date, manufactured_date, received_qty, on_hand_qty, status, is_active | expiry_date ASC |
| ロット移動 | `lot_movements` | lot_id, movement_type, quantity, source_type, source_id, customer_id, ship_to_id, created_at, is_active | created_at DESC |

### 5.3 監査

| 表示名 | 物理名 | 一覧の主要カラム | 既定順 |
|---|---|---|---|
| 監査ログ | `audit_logs` | table_name, record_id, action, user_id, created_at | created_at DESC |

監査ログの`old_data`と`new_data`は一覧に直接展開せず、詳細ドロワーだけで表示する。`audit_logs`には`is_active`がないため、有効状態フィルターを表示しない。

## 6. 外部キーの補助表示

UUIDだけでは判別しにくいため、次の代表値を補助表示する。

| 参照先 | 代表値 |
|---|---|
| customers | `customer_code + clinic_name` |
| customer_addresses | `ship_to_name` |
| suppliers | `supplier_code + supplier_name` |
| products | `product_code + product_name` |
| sales_orders | `order_no` |
| sales_order_lines | 親受注の`order_no + product_name` |
| purchase_orders | `po_no` |
| purchase_order_lines | 親発注の`po_no + product_name` |
| invoices | `invoice_no` |
| import_applications | `application_no` |
| shipments | `shipment_no` |
| lots | `lot_no + product_name` |

表示例：

```text
さくら美容クリニック（cst-001）
550e8400-e29b-41d4-a716-446655440000
```

補助表示の取得に失敗した場合でも一覧全体をエラーにせず、UUIDだけを表示する。

## 7. API仕様

既存の`/api/*`認証ミドルウェア配下へ追加する。すべてGETのみとし、POST、PATCH、PUT、DELETEは定義しない。

### 7.1 テーブル定義一覧

```http
GET /api/master/tables
```

レスポンス：

```json
{
  "items": [
    {
      "name": "customers",
      "label": "顧客",
      "category": "master",
      "description": "クリニックの請求先・連絡先・支払条件",
      "hasActiveFlag": true,
      "defaultSort": "customer_code",
      "defaultOrder": "asc"
    }
  ]
}
```

### 7.2 レコード一覧

```http
GET /api/master/tables/:tableName/rows
```

クエリ：

| 名前 | 型 | 必須 | 初期値 | 制約 |
|---|---|---|---|---|
| `q` | string | 任意 | 空 | 最大100文字 |
| `isActive` | `true` / `false` | 任意 | 未指定 | `is_active`を持つテーブルのみ |
| `sort` | string | 任意 | テーブル既定値 | テーブルごとの許可カラムのみ |
| `order` | `asc` / `desc` | 任意 | テーブル既定値 | それ以外は400 |
| `limit` | number | 任意 | 50 | 25、50、100のみ |
| `offset` | number | 任意 | 0 | 0以上の整数 |

レスポンス：

```json
{
  "table": {
    "name": "customers",
    "label": "顧客",
    "description": "クリニックの請求先・連絡先・支払条件"
  },
  "columns": [
    {
      "name": "customer_code",
      "label": "顧客コード",
      "dataType": "text",
      "sortable": true,
      "visible": true
    }
  ],
  "items": [
    {
      "id": "550e8400-e29b-41d4-a716-446655440000",
      "values": {
        "customer_code": "cst-001",
        "clinic_name": "さくら美容クリニック"
      },
      "displayValues": {}
    }
  ],
  "total": 1,
  "limit": 50,
  "offset": 0
}
```

- `values`のキーはDBカラム名と一致するsnake_caseとする。この画面は物理テーブル確認の用途があるためcamelCaseへ変換しない。
- `displayValues`は外部キー等の補助表示を返す。例：`{"customer_id":"cst-001 さくら美容クリニック"}`。
- 一覧レスポンスにも詳細表示に必要な全カラムを含める。`visible`は初期一覧に表示するかどうかを表す。
- DBのエラー内容、SQL文、接続情報はレスポンスへ含めない。

### 7.3 HTTPステータス

| 状態 | ステータス | エラーコード |
|---|---:|---|
| 正常 | 200 | - |
| クエリ不正 | 400 | `VALIDATION_ERROR` |
| 未ログイン・トークン不正 | 401 | `UNAUTHORIZED` |
| 許可されていないテーブル | 404 | `TABLE_NOT_FOUND` |
| サーバーエラー | 500 | `INTERNAL_ERROR` |

## 8. サーバー実装要件

### 8.1 セキュリティ

- URLの`:tableName`をSQL文字列へ直接埋め込まない。
- 第5章の22テーブルをコード上の固定許可リストとして定義する。
- テーブル名、検索対象カラム、表示カラム、並び替えカラム、既定順はすべて許可リストから取得する。
- `sort`もリクエスト値を直接SQLへ埋め込まず、許可リスト上の物理カラム名へ解決する。
- `q`、`isActive`、`limit`、`offset`は必ずプレースホルダーでバインドする。
- `information_schema`をクライアントへ自由に公開しない。
- PostgreSQLのシステムテーブル、環境変数、DB接続情報は表示対象にしない。
- 認証は既存の`createAuthMiddleware`を利用する。ロール判定は追加しない。

### 8.2 検索

- 検索対象は各テーブル定義の`searchableColumns`に列挙する。
- text、varchar、charは`ILIKE '%' || $n || '%'`で検索する。
- UUID、numeric、dateは文字列表現への完全一致または前方一致を許可する。
- JSONBの全文検索は初期リリースでは行わない。
- 複数カラムはOR条件、`isActive`とはAND条件で組み合わせる。

### 8.3 レイヤー構成

既存の`spec/architecture.md`に従い、次の責務に分ける。

| 層 | 実装内容 |
|---|---|
| handler | パス・クエリのZod検証、service呼び出し、JSONレスポンス |
| service | 許可されたテーブル定義の解決、検索・ページング条件の組み立て |
| domain | テーブル定義、カラム定義、レスポンス型、repository interface |
| repository | 許可済み定義だけを使ったSELECT、COUNT、補助表示の取得 |

推奨ファイル：

```text
src/server/
├── domain/
│   ├── entities/master-table.entity.ts
│   └── repositories/master-table.repository.interface.ts
├── handler/
│   ├── master-table.handler.ts
│   └── dto/master-table.schemas.ts
├── service/master-table.service.ts
└── repository/pg-master-table.repository.ts
```

既存の顧客・製品API（`GET /api/customers`、`GET /api/products`）は受注登録画面等で利用しているため削除しない。

## 9. フロントエンド実装要件

推奨ファイル：

```text
src/frontend/
├── features/masterTable/
│   ├── api/masterTableApi.ts
│   ├── components/MasterTableToolbar.tsx
│   ├── components/MasterDataGrid.tsx
│   ├── components/MasterRecordDrawer.tsx
│   └── types/masterTable.ts
└── pages/MasterPage.tsx
```

- サーバーデータはTanStack Queryで取得する。
- queryKeyには`tableName`、`q`、`isActive`、`sort`、`order`、`limit`、`offset`をすべて含める。
- 前ページのデータを維持するため`placeholderData`を利用する。
- 検索条件とページングは`useSearchParams`でURLと同期する。
- APIアクセスは既存の`apiClient`を利用し、認証トークンの付与と401時の処理を共通化する。
- 表示ラベルや公開テーブル一覧をフロントだけで決定しない。`GET /api/master/tables`の結果を正とする。
- 既存の`MasterPage`にある顧客・製品の固定2タブは、新しいテーブル選択UIへ置き換える。

## 10. 状態別表示

| 状態 | 表示 |
|---|---|
| 初回読込中 | テーブル領域にローディング表示 |
| 再検索中 | 前回データを残し、ツールバー付近に小さい読み込み表示 |
| 0件 | 「条件に一致するデータがありません」 |
| APIエラー | 既存の`ErrorAlert`と「再読み込み」ボタン |
| テーブル定義取得失敗 | テーブル選択を無効化し、画面全体にエラー表示 |
| 補助表示取得失敗 | UUIDを表示し、一覧自体は正常表示 |

## 11. アクセシビリティ

- セレクト、検索、ページ件数には視覚表示されるlabelを付ける。
- テーブルには`caption`または`aria-label`で日本語テーブル名を設定する。
- 並び替え状態は`aria-sort`で通知する。
- 詳細ドロワーを開いたら閉じるボタンへフォーカスを移す。
- ドロワーを閉じたら、開く前に操作していた行または詳細ボタンへフォーカスを戻す。
- 色だけで有効・無効、状態、並び順を表現しない。

## 12. 性能要件

- 一覧APIは必ずDB側でページングし、全件を一括取得しない。
- `limit`の最大値は100とする。
- 一覧APIの目標応答時間は、通常データ量で2秒以内とする。
- 検索・既定並び順に利用する既存インデックスを確認し、実データで遅い場合だけ追加マイグレーションを作成する。
- 外部キーの補助表示で1行ごとにSQLを発行しない。JOINまたは一括取得を使用する。

## 13. 受入条件

1. 上部メニューの一番右に「マスタ管理」が表示される。
2. 「マスタ管理」を押すと`/master`へ遷移し、メニューがアクティブ表示になる。
3. 第5章の22テーブルを選択できる。
4. 初期表示では顧客テーブルが50件単位で表示される。
5. テーブル変更、検索、絞り込み、並び替え、ページ変更がURLへ反映される。
6. ブラウザの戻る・進むで直前の表示条件へ戻れる。
7. `is_active`を持つテーブルでは有効・無効を絞り込める。
8. `audit_logs`では有効状態フィルターが表示されない。
9. 行の詳細から、そのレコードの全カラムを確認できる。
10. 外部キーにUUIDと参照先名称が表示される。
11. `old_data`と`new_data`が整形JSONで表示される。
12. 画面から登録、編集、削除を実行できない。
13. 未ログインでAPIへアクセスすると401になる。
14. 許可リスト外のテーブル名を指定すると404になり、SQLエラーやスキーマ情報が漏れない。
15. 不正な`sort`、`order`、`limit`を指定すると400になる。
16. 型チェック、既存テスト、新規API・画面テストがすべて成功する。

## 14. 必須テスト

### 14.1 サーバー

- 許可された22テーブルのメタデータを返す。
- 許可リスト外のテーブルを拒否する。
- 検索値がSQLパラメーターとして扱われ、SQLインジェクション文字列で壊れない。
- 許可されていない並び替えカラムを拒否する。
- limit 25、50、100を受理し、それ以外を拒否する。
- offsetとtotalが正しい。
- is_activeの有無に応じてフィルターを適用または拒否する。
- 認証なしのアクセスを拒否する。
- audit_logsを参照できるが、変更APIが存在しない。

### 14.2 フロントエンド

- メニューに「マスタ管理」が表示される。
- 初期テーブルとしてcustomersを選ぶ。
- 分類・テーブル変更でページを1へ戻す。
- 検索が300msデバウンスされる。
- URLクエリから画面状態を復元する。
- ローディング、0件、エラーを表示する。
- 行クリックで詳細ドロワーを開閉する。
- audit_logsのJSONを整形表示する。
- キーボードだけでテーブル選択、並び替え、詳細表示、ドロワーを閉じる操作ができる。
