import { useState } from 'react';
import { Link } from 'react-router-dom';
import { formatCurrency } from '../../../lib/format';
import type { AiOrderDraft, AiOrderStatus } from '../../../../shared/ai-order.types';

interface AiOrderDraftCardProps {
  draft: AiOrderDraft;
  status: AiOrderStatus;
  orderId: string | null;
  orderNo: string | null;
  submitting: boolean;
  onApprove: () => void;
  onRequestEdit: () => void;
  onOpenManual: () => void;
}

/** 受注下書きの確認・承認カード。担当者が承認するまで登録APIは呼ばない。 */
export function AiOrderDraftCard({
  draft,
  status,
  orderId,
  orderNo,
  submitting,
  onApprove,
  onRequestEdit,
  onOpenManual,
}: AiOrderDraftCardProps) {
  const [confirming, setConfirming] = useState(false);
  const total = draft.lines.reduce((sum, line) => sum + line.quantity * line.unitPrice, 0);
  const completed = Boolean(orderId) || status === 'completed';

  return (
    <section className="ai-draft-card" aria-label="受注下書き">
      <header className="ai-draft-header">
        <h3>受注下書き</h3>
        <span className="ai-draft-badge">{completed ? '登録済み' : '承認待ち'}</span>
      </header>

      <dl className="ai-draft-meta">
        <div>
          <dt>顧客</dt>
          <dd>{draft.customerName}</dd>
        </div>
        <div>
          <dt>配送先</dt>
          <dd>{draft.shipToName}</dd>
        </div>
        <div>
          <dt>顧客希望（経過メモ）</dt>
          <dd>{draft.customerRequestNote ?? '未指定'}</dd>
        </div>
        <div>
          <dt>受注方法</dt>
          <dd>{draft.orderChannel}</dd>
        </div>
        {draft.salesRep ? (
          <div>
            <dt>営業担当</dt>
            <dd>{draft.salesRep}</dd>
          </div>
        ) : null}
        {draft.note ? (
          <div className="ai-draft-wide">
            <dt>備考</dt>
            <dd>{draft.note}</dd>
          </div>
        ) : null}
        {draft.billingNote ? (
          <div className="ai-draft-wide">
            <dt>請求・輸入関係の備考</dt>
            <dd>{draft.billingNote}</dd>
          </div>
        ) : null}
      </dl>

      <div className="ai-draft-lines-wrap">
        <table className="ai-draft-lines">
          <thead>
            <tr>
              <th>製品</th>
              <th>数量</th>
              <th>単位</th>
              <th>単価</th>
              <th>金額</th>
            </tr>
          </thead>
          <tbody>
            {draft.lines.map((line, index) => (
              <tr key={`${line.productId}-${index}`}>
                <td>
                  {line.productName}
                  <span className="ai-draft-product-code">{line.productCode}</span>
                </td>
                <td>{line.quantity}</td>
                <td>{line.orderUnit ?? '—'}</td>
                <td>{formatCurrency(line.unitPrice, 'JPY')}</td>
                <td>{formatCurrency(line.quantity * line.unitPrice, 'JPY')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="ai-draft-total">
        <span>概算金額（税抜）</span>
        <strong>{formatCurrency(total, 'JPY')}</strong>
      </div>
      {!completed ? (
        <p className="ai-draft-note">
          金額は概算です。登録時にサーバーで単価が再計算されます。
        </p>
      ) : null}

      {completed ? (
        <div className="ai-draft-result" role="status">
          <p>
            受注を登録しました{orderNo ? `（受注番号：${orderNo}）` : ''}。
          </p>
          {orderId ? (
            <Link to={`/orders/${orderId}`} className="ai-draft-link">
              受注詳細を開く
            </Link>
          ) : null}
        </div>
      ) : confirming ? (
        <div className="ai-draft-confirm" role="alertdialog" aria-label="受注登録の確認">
          <p>この内容で受注を登録します。よろしいですか？</p>
          <div className="ai-draft-actions">
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={submitting}
              onClick={() => {
                setConfirming(false);
                onApprove();
              }}
            >
              {submitting ? '登録中…' : '登録する'}
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={submitting}
              onClick={() => setConfirming(false)}
            >
              キャンセル
            </button>
          </div>
        </div>
      ) : (
        <div className="ai-draft-actions">
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={submitting || status === 'submitting'}
            onClick={() => setConfirming(true)}
          >
            {submitting ? '登録中…' : 'この内容で登録'}
          </button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={onRequestEdit}>
            AIに修正を依頼
          </button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={onOpenManual}>
            手動フォームで確認・編集
          </button>
        </div>
      )}
    </section>
  );
}
