
---

## ワークフロー（`spec/design_sample/workflow.html`）稼働チェック結果（2026-11-27）

### 総合判定

**アプリコード（API・画面）は UC-01〜UC-09 の一連のワークフローを回せる状態です。**（`npm run typecheck`・`npm test` 55 件・`npm run build` すべて成功）

ただし、本番環境（`https://hamint-delivery.vercel.app`）で実際に回すには次の 2 点が未実施のため、ユーザー側での作業が必要です。

1. **DB マイグレーション適用**：`migration/0005_order_management_sheet.sql` を本番 DB（Supabase）へ適用すること。
2. **デプロイ**：今回の改修コード（サーバー API + フロントエンド）を Vercel へデプロイすること。

### UC 別チェック結果

| UC | 内容 | 状態 | 対応 API / 画面 | 備考 |
|---|---|---|---|---|
| UC-01 | 見積 | 稼働可 | `/quotations`, `/api/quotations` | BR-11（番号重複禁止）・BR-12（受注後変更不可・1対1変換）・BR-13（受注時に価格マスタから単価解決）を実装済み。 |
| UC-02 | 受注 | 稼働可 | `/orders/new`, `/orders/:id`, `/api/sales-orders` | BR-21（単価確定）・BR-22（未出荷のみ取消）・運用列編集・経過メモ（BR-92 論理削除）を実装済み。 |
| UC-03 | 請求（前請求） | 稼働可 | `/billing`, `/orders/:id`, `/api/invoices` | BR-31（二重請求防止）・BR-32（月締め顧客拒否）・BR-33（送付前の期限空欄可）・BR-34（削除不可）・送付編集（`+14日` 自動設定）を実装済み。 |
| UC-04 | 入金 | 稼働可 | `/billing`, `/orders/:id`, `/api/invoices/:id/payments` | BR-41（未入金の動的算出）・BR-42/BR-04（入金済＋配達済で完了）・BR-43（アラート日超過強調表示）を実装済み。 |
| UC-05 | 発注 | 稼働可 | `/purchase-orders`, `/api/purchase-orders` | BR-51（受注明細紐づけ）・BR-52（数量一致）・箱/PL/payoneer 提出日の編集を実装済み。 |
| UC-06 | 薬監 | 稼働可 | `/imports`, `/api/import-applications` | 薬監書類 送付日/返送日・厚生局申請番号・輸送業者提出日・BR-62（差戻し状態と備考）を実装済み。 |
| UC-07 | 直送・配達 | 稼働可 | `/shipments`, `/api/shipments/direct` | BR-71（発注・受注・配送先の紐づけ）・予約段階登録 → `PATCH` で発送日更新 → 納品日記録で受注明細「出荷済」・入金済みなら受注「完了」まで一連で動作。事務所経由の転送は既存の国際輸送＋国内配送で対応可。 |
| UC-08 | 月締め請求 | 稼働可 | `/billing`, `/api/invoices/monthly` | 20日締め/末締め（31）の期間計算・BR-81（同月重複防止）・BR-82（既請求明細除外）を実装済み。 |
| UC-09 | オーダー管理表 | 稼働可 | `/order-management`, `/api/order-management` | `v_order_management` 全列表示・検索/営業/受注日/アラート（未入金期限超過・未配達・請求書未送付）絞り込み・行クリックで受注詳細（経過メモ追加）へ遷移。 |

### システム上で強制していない業務ルール・要確認事項

以下の項目は、現時点ではシステムによるハードブロック（エラーで止める処理）を入れておらず、運用または仕様確定後の追加判断が必要です。

1. **未入金時の配達保留（BR-03 / BR-53 / BR-73）**：`ShipmentService`（直送登録・出荷・納品）では請求の入金状態によるブロックを行っていません（`OrderManagementPage` や `BillingPage` のアラート表示で事務担当が確認し、配達手配を止める運用）。前請求の顧客で未入金時に配達登録を警告・禁止するか要確認。
2. **在庫確認「未」での発注抑止（UC-02 例外）**：`PurchaseOrderService.createAndConfirmPo` は受注明細の `stockCheckStatus` による発注ブロックを行っていません。システムで止める必要があるか要確認。
3. **土曜配達（BR-72）**：専用フラグはなく、`shipping_note`（配送備考）へ記載する運用です。
4. **`workflow.html`「この仕様で新しく置いた前提」の未決事項**：入金前発注の可否（UC-05）、月締め顧客の未入金配達可否（BR-83）、月締めの受注日基準、薬監不要製品のスキップ条件、AP 列「AWARD」の用途。
