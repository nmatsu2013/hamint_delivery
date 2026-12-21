# migration

データベースのスキーマ変更 SQL を配置します。

- [`create.sql`](./create.sql): `master-definitions.md` に基づく初期 PostgreSQL スキーマ
- [`0002_spec_detail.sql`](./0002_spec_detail.sql): 監査ログ、製品の拡張項目（`spec_note` / `usage` / `priority_class`）、監査トリガー
- [`0003_harden_audit_logs.sql`](./0003_harden_audit_logs.sql): 監査ログの UPDATE / DELETE / TRUNCATE 権限剥奪
- [`0004_remove_roles.sql`](./0004_remove_roles.sql): 権限管理廃止に伴う監査ログのロール列削除
- [`0005_order_management_sheet.sql`](./0005_order_management_sheet.sql): オーダー管理表（Excel）対応。選択肢マスタ `option_values`、見積 `quotations` / `quotation_lines`、経過メモ `order_status_notes`、受注〜配達の運用列、直送 `shipments.direction = 'direct'`、一覧ビュー `v_order_management`（詳細は [`spec/edit_migration.md`](../spec/edit_migration.md)）
- [`0006_meeting_1202.sql`](./0006_meeting_1202.sql): 12/2 打ち合わせ対応。入金状態、輸入確認・通関、名称パターン、CSV取込、割引率、権限を追加
- [`0007_medical_profiles.sql`](./0007_medical_profiles.sql): 顧客（医療法人・クリニック）の画像、所属医師プロフィール、顔写真・資格証明画像を追加
- [`0008_customer_destinations_and_names.sql`](./0008_customer_destinations_and_names.sql): 顧客1対複数配送先の関係を明示し、顧客の正式名・カナ名・別名・振込名義を1名称1レコードで管理
- [`0009_customs_brokers.sql`](./0009_customs_brokers.sql): 通関業者マスタを追加し、既存の輸入申請に登録済みの通関業者を初期データとして移行
- [`0010_todo_tasks.sql`](./0010_todo_tasks.sql): 受注・発注・輸入・配送から自動生成するTODOと完了状態を保存
- [`0011_sales_order_idempotency.sql`](./0011_sales_order_idempotency.sql): 受注登録の冪等性（AI受注フローで必須、手動フローは任意）
- [`0012_ai_order_postgres_store.sql`](./0012_ai_order_postgres_store.sql): DynamoDBの権限がない環境向けのPostgreSQL AIセッションストア（`AI_SESSION_STORE=postgres` のときだけ使用）
- [`0013_import_type_masters.sql`](./0013_import_type_masters.sql): 輸入費用の料金種別・輸入確認申請種別マスタと初期候補を追加
- [`0014_delivery_schedules.sql`](./0014_delivery_schedules.sql): 顧客・製品別の週間配送スケジュールとサンプル日程を追加
- [`0015_import_application_awb.sql`](./0015_import_application_awb.sql): 輸入申請にAWB（航空運送状番号）を追加
- [`products-seed.sql`](./products-seed.sql): サンプルデータ（製品28件・さくら美容クリニック1件・受注6件・発注4件・輸入申請4件・配送5件・ロット3件・請求2件）
- [`0037_customer_billing_hierarchy.sql`](./0037_customer_billing_hierarchy.sql): 請求先 `billing_accounts`・医療法人 `medical_corporations`・院の請求先割当 `customer_billing_assignments` を追加し、既存顧客・請求を移行（GAP-01）
- [`0038_representative_doctor.sql`](./0038_representative_doctor.sql): 医師免許番号と代表医師IDを追加し、最古の有効医師を代表者として補完（GAP-02）
- [`0039_sales_order_global_sequence.sql`](./0039_sales_order_global_sequence.sql): 受注の受付順全体通番 `reception_no` とDB sequenceを追加（GAP-03）
- [`0040_purchase_order_shipping_dates.sql`](./0040_purchase_order_shipping_dates.sql): 発注の納期予定日・納期確定日・取消理由を追加し、既存希望納期を経過メモへ移行（GAP-04/05）
- [`0041_invoice_documents_and_send_history.sql`](./0041_invoice_documents_and_send_history.sql): 請求書帳票版 `invoice_documents` と送付履歴 `invoice_send_history` を追加（GAP-06）
- [`0042_import_application_cleanup.sql`](./0042_import_application_cleanup.sql): 申告番号の退避・削除、輸送業者・輸入費用メモを追加（GAP-07）
- [`0046_add_visit_order_channel.sql`](./0046_add_visit_order_channel.sql): 受注方法に「訪問」を追加
- [`0047_billing_account_contact.sql`](./0047_billing_account_contact.sql): 請求先にご担当者欄を追加
- [`0048_transfer_method_options.sql`](./0048_transfer_method_options.sql): 入金方法 `TransferMethod` の選択肢を追加

## 適用方法

```bash
npm run db:migrate            # migration/*.sql（seed除く）をファイル名順に適用
npm run db:seed               # products が空のときだけシードを投入
npm run db:seed -- --reset    # 既存サンプルデータを削除し、C001の受注6件を再投入
```

`create.sql` は `btree_gist` 拡張を利用します。全テーブルで RLS を有効にしていますが、ロールやアクセス範囲が未定義のためポリシーは含めていません。アプリケーション利用前に、運用環境に合わせた RLS ポリシーを追加してください。

`products-seed.sql` は `shipments.direction` と `lot_movements.movement_type` を CHECK 制約に合わせて英語コード（`international` / `domestic`、`receipt` / `shipment`）で投入します。API の日本語ラベルへの変換はアプリ側で行います。
