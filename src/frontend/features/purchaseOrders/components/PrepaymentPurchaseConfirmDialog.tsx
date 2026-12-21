interface PrepaymentPurchaseConfirmDialogProps {
  pending: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export const PREPAYMENT_OVERRIDE_REASON = '画面の警告「入金前ですが発注しますか？」で「はい」を選択';

export function PrepaymentPurchaseConfirmDialog({
  pending,
  onConfirm,
  onCancel,
}: PrepaymentPurchaseConfirmDialogProps) {
  return (
    <div
      className="app-modal-backdrop confirm-dialog-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !pending) onCancel();
      }}
    >
      <section
        className="app-modal confirm-dialog"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="prepayment-purchase-title"
        aria-describedby="prepayment-purchase-description"
      >
        <div className="confirm-dialog-icon" aria-hidden="true">!</div>
        <h2 id="prepayment-purchase-title">入金前の発注確認</h2>
        <p id="prepayment-purchase-description">入金前ですが発注しますか？</p>
        <div className="app-modal-actions confirm-dialog-actions">
          <button type="button" className="btn btn-secondary" disabled={pending} onClick={onCancel}>
            いいえ
          </button>
          <button type="button" className="btn btn-primary" disabled={pending} onClick={onConfirm}>
            {pending ? '発注中…' : 'はい'}
          </button>
        </div>
      </section>
    </div>
  );
}
