BEGIN;

-- 入金状態を「入金済み」に変更しただけで旧実装が自動生成した入金を無効化する。
-- 実際に入力された入金は、通常の入金登録による履歴と区別して保持する。
WITH manual_paid_changes AS (
  SELECT invoice_id, created_at
  FROM invoice_payment_status_history
  WHERE to_status = 'paid'
    AND is_correction
    AND note = '請求編集画面から入金状態を変更'
), synthetic_payments AS (
  SELECT DISTINCT p.id
  FROM payments p
  JOIN manual_paid_changes h ON h.invoice_id = p.invoice_id
  WHERE p.is_active
    AND p.method IS NULL
    AND p.fee IS NULL
    AND p.created_at BETWEEN h.created_at - interval '5 seconds' AND h.created_at + interval '5 seconds'
)
UPDATE payments p
SET is_active = false,
    updated_at = now()
FROM synthetic_payments s
WHERE p.id = s.id;

WITH affected_invoices AS (
  SELECT DISTINCT invoice_id
  FROM invoice_payment_status_history
  WHERE to_status = 'paid'
    AND is_correction
    AND note = '請求編集画面から入金状態を変更'
), paid_totals AS (
  SELECT inv.id,
         inv.amount,
         coalesce(sum(p.paid_amount) FILTER (WHERE p.is_active), 0) AS paid_amount
  FROM invoices inv
  JOIN affected_invoices affected ON affected.invoice_id = inv.id
  LEFT JOIN payments p ON p.invoice_id = inv.id
  WHERE inv.is_active
  GROUP BY inv.id, inv.amount
)
UPDATE invoices inv
SET status = CASE
      WHEN totals.paid_amount >= totals.amount AND totals.amount > 0 THEN '入金済'
      WHEN totals.paid_amount > 0 THEN '一部入金'
      ELSE '請求済'
    END,
    payment_status = CASE
      WHEN totals.paid_amount >= totals.amount AND totals.amount > 0 THEN 'paid'
      ELSE 'unpaid'
    END,
    updated_at = now()
FROM paid_totals totals
WHERE inv.id = totals.id
  AND (
    inv.status IS DISTINCT FROM CASE
      WHEN totals.paid_amount >= totals.amount AND totals.amount > 0 THEN '入金済'
      WHEN totals.paid_amount > 0 THEN '一部入金'
      ELSE '請求済'
    END
    OR inv.payment_status IS DISTINCT FROM CASE
      WHEN totals.paid_amount >= totals.amount AND totals.amount > 0 THEN 'paid'
      ELSE 'unpaid'
    END
  );

COMMIT;
