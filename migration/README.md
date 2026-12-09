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

## 適用方法

```bash
npm run db:migrate            # migration/*.sql（seed除く）をファイル名順に適用
npm run db:seed               # products が空のときだけシードを投入
npm run db:seed -- --reset    # 既存サンプルデータを削除し、C001の受注6件を再投入
```

`create.sql` は `btree_gist` 拡張を利用します。全テーブルで RLS を有効にしていますが、ロールやアクセス範囲が未定義のためポリシーは含めていません。アプリケーション利用前に、運用環境に合わせた RLS ポリシーを追加してください。

`products-seed.sql` は `shipments.direction` と `lot_movements.movement_type` を CHECK 制約に合わせて英語コード（`international` / `domestic`、`receipt` / `shipment`）で投入します。API の日本語ラベルへの変換はアプリ側で行います。
