import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import type { AiOrderDraft, AiOrderStatus } from '../../../../shared/ai-order.types';
import { ErrorAlert } from '../../../components/elements/StateViews';
import { createSalesOrderIdempotent } from '../../salesOrders/api/salesOrdersApi';
import type { CreateSalesOrderPayload } from '../../../types/api';
import {
  completeAiOrder,
  createAiOrderSession,
  deleteAiOrderAttachment,
  uploadAiOrderAttachment,
  type OrderDocumentAttachment,
} from '../api/aiOrderApi';
import { useAiOrderAgent } from '../hooks/useAiOrderAgent';
import { useAiOrderHandoffStore, useAiOrderStore } from '../store/aiOrderStore';
import { AiChatMessage } from './AiChatMessage';
import { AiCandidateChoices } from './AiCandidateChoices';
import { AiOrderDraftCard } from './AiOrderDraftCard';

const STATUS_LABEL: Record<AiOrderStatus, string> = {
  idle: '待機中',
  running: '確認中',
  needs_input: '確認待ち',
  awaiting_approval: '承認待ち',
  submitting: '登録中',
  completed: '完了',
  failed: 'エラー',
  cancelled: '中断',
};

const EXAMPLE_PROMPTS = [
  'ルラ美容クリニックの渋谷本院へFiora thread Cog 360を50箱、MAIL受注で登録して',
  'みなと皮膚科の既定配送先にAce needle 34G 2mmを200個',
  'ルラ美容クリニックへ商品コードABC-001を10箱、FAX受注で登録して',
];

const PURCHASE_DOCUMENT_EXAMPLE_PROMPTS = [
  '発注番号 po261211-02 の内容を発注書に反映して',
];

const aiSafetyImageUrl = new URL('../../../../../help/ai_allow.png', import.meta.url).href;

interface AiOrderPanelProps {
  onClose: () => void;
}

/** 受注一覧の右側に表示するAIチャットパネル。 */
export function AiOrderPanel({ onClose }: AiOrderPanelProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const { sendMessage, abort, restart } = useAiOrderAgent();
  const { status, messages, draft, pendingQuestion, error, sessionId, orderId, orderNo, activeRequestId } =
    useAiOrderStore();
  const [input, setInput] = useState('');
  const [confirmRestart, setConfirmRestart] = useState(false);
  const [safetyOpen, setSafetyOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [registerError, setRegisterError] = useState<unknown>(null);
  const [attachments, setAttachments] = useState<OrderDocumentAttachment[]>([]);
  const [attachmentProcessing, setAttachmentProcessing] = useState(false);
  const [attachmentError, setAttachmentError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const busy = activeRequestId !== null || attachmentProcessing;
  const isPurchaseDocumentPage = location.pathname.startsWith('/purchase-documents/');
  const examplePrompts = isPurchaseDocumentPage
    ? PURCHASE_DOCUMENT_EXAMPLE_PROMPTS
    : EXAMPLE_PROMPTS;

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (safetyOpen) {
        setSafetyOpen(false);
        return;
      }
      if (busy) {
        void abort().finally(onClose);
      } else {
        onClose();
      }
    };
    document.addEventListener('keydown', handleEscape);
    return () => document.removeEventListener('keydown', handleEscape);
  }, [abort, busy, onClose, safetyOpen]);

  const handleClose = () => {
    if (busy) {
      void abort().finally(onClose);
    } else {
      onClose();
    }
  };

  const submit = () => {
    const value = input.trim();
    if (!value || busy || status === 'completed') return;
    setInput('');
    void sendMessage(value);
  };

  const requestRestart = () => {
    if (draft || messages.length > 0) {
      setConfirmRestart(true);
    } else {
      restart();
    }
  };

  const openManual = () => {
    if (!draft) return;
    useAiOrderHandoffStore.getState().setDraft(draft);
    navigate('/orders/new');
  };

  const register = async () => {
    if (!draft) return;
    setSubmitting(true);
    setRegisterError(null);
    useAiOrderStore.getState().setStatus('submitting');
    try {
      const order = await createSalesOrderIdempotent(toCreatePayload(draft), draft.draftId);
      await queryClient.invalidateQueries({ queryKey: ['sales-orders'] });
      await queryClient.invalidateQueries({ queryKey: ['dashboard-kpis'] });
      const store = useAiOrderStore.getState();
      store.setOrderResult(order.id, order.orderNo);
      store.setStatus('completed');
      if (sessionId) {
        try {
          const snapshot = await completeAiOrder({
            sessionId,
            orderId: order.id,
            orderNo: order.orderNo,
          });
          useAiOrderStore.getState().hydrate(snapshot);
        } catch {
          // 受注登録自体は成功しているため、完了通知の失敗は表示だけに留める
        }
      }
    } catch (caught) {
      setRegisterError(caught);
      useAiOrderStore.getState().setStatus('awaiting_approval');
    } finally {
      setSubmitting(false);
    }
  };

  const ensureSession = async (): Promise<string> => {
    const current = useAiOrderStore.getState().sessionId;
    if (current) return current;
    const snapshot = await createAiOrderSession();
    useAiOrderStore.getState().hydrate(snapshot);
    return snapshot.sessionId;
  };

  const handleFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    if (files.length === 0) return;
    setAttachmentError(null);
    if (attachments.length + files.length > 5) {
      setAttachmentError('1回の会話に添付できるファイルは5件までです。');
      return;
    }
    setAttachmentProcessing(true);
    try {
      const currentSessionId = await ensureSession();
      const extractionMessages: string[] = [];
      for (const file of files) {
        const attachment = await uploadAiOrderAttachment(currentSessionId, file);
        setAttachments((prev) => [...prev, attachment]);
        const text = attachment.extraction?.text?.trim();
        const warnings = attachment.extraction?.warnings ?? [];
        if (attachment.status === 'failed' || attachment.error) {
          setAttachmentError(`${file.name}: ${attachment.error ?? '読み取りに失敗しました'}`);
          continue;
        }
        extractionMessages.push(
          [
            `注文書からの抽出結果（${file.name}）`,
            text || '（文字を抽出できませんでした）',
            warnings.length > 0 ? `警告：${warnings.join(' / ')}` : '',
            'この内容から受注下書きを作成してください。読み取れない項目は推測せず確認してください。',
          ].filter(Boolean).join('\n'),
        );
      }
      if (extractionMessages.length > 0) {
        await sendMessage(extractionMessages.join('\n\n'));
      }
    } catch (caught) {
      setAttachmentError(caught instanceof Error ? caught.message : 'ファイルの読み取りに失敗しました');
    } finally {
      setAttachmentProcessing(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const removeAttachment = async (attachment: OrderDocumentAttachment) => {
    const current = useAiOrderStore.getState().sessionId;
    if (!current) return;
    try {
      await deleteAiOrderAttachment(current, attachment.id);
      setAttachments((prev) => prev.filter((item) => item.id !== attachment.id));
    } catch (caught) {
      setAttachmentError(caught instanceof Error ? caught.message : '添付ファイルを削除できません');
    }
  };

  const handleTabTrap = (event: React.KeyboardEvent<HTMLElement>) => {
    if (event.key !== 'Tab' || window.innerWidth > 720) return;
    const container = panelRef.current;
    if (!container) return;
    const focusable = Array.from(
      container.querySelectorAll<HTMLElement>(
        'button:not([disabled]), textarea, input, select, a[href]',
      ),
    ).filter((element) => element.offsetParent !== null);
    if (focusable.length === 0) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };

  return (
    <>
      <button
        type="button"
        className="ai-order-backdrop"
        aria-label="AIパネルを閉じる"
        onClick={handleClose}
      />
      <aside
        id="ai-order-panel"
        ref={panelRef}
        className="ai-order-panel"
        role="complementary"
        aria-label="AI受注登録"
        onKeyDown={handleTabTrap}
      >
        <header className="ai-order-header">
          <div className="ai-order-title-group">
            <div className="ai-order-title">
              <h2>AIにお願いする</h2>
              <span className={`ai-order-status ai-order-status-${status}`}>
                {STATUS_LABEL[status]}
              </span>
            </div>
            <button
              type="button"
              className="ai-order-safety-link"
              aria-haspopup="dialog"
              aria-expanded={safetyOpen}
              aria-controls="ai-order-safety-dialog"
              onClick={() => setSafetyOpen(true)}
            >
              AIにおける安全確保
            </button>
          </div>
          <div className="ai-order-header-actions">
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={busy}
              onClick={requestRestart}
            >
              新しい会話
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              aria-label="AIパネルを閉じる"
              onClick={handleClose}
            >
              閉じる
            </button>
          </div>
        </header>

        {safetyOpen ? (
          <div
            className="ai-order-safety-backdrop"
            role="presentation"
            onMouseDown={(event) => {
              if (event.target === event.currentTarget) setSafetyOpen(false);
            }}
          >
            <section
              id="ai-order-safety-dialog"
              className="ai-order-safety-dialog"
              role="dialog"
              aria-modal="true"
              aria-labelledby="ai-order-safety-title"
            >
              <header className="ai-order-safety-header">
                <div>
                  <span>AI SAFETY</span>
                  <h2 id="ai-order-safety-title">AIにおける安全確保</h2>
                </div>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  aria-label="安全確保の説明を閉じる"
                  onClick={() => setSafetyOpen(false)}
                >
                  閉じる
                </button>
              </header>
              <div className="ai-order-safety-body">
                <img
                  src={aiSafetyImageUrl}
                  alt="ブラウザから外部AIへ送るのは入力文のみで、住所・単価・商品情報は業務DBとブラウザの間だけで照合され、外部AIと業務DBは直接接続されない仕組み"
                />
              </div>
            </section>
          </div>
        ) : null}

        {confirmRestart ? (
          <div className="ai-order-confirm" role="alertdialog" aria-label="新しい会話の確認">
            <p>未登録の下書きがあります。破棄して新しい会話を開始しますか？</p>
            <div className="ai-order-header-actions">
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => {
                  setConfirmRestart(false);
                  setInput('');
                  setAttachments([]);
                  setAttachmentError(null);
                  restart();
                }}
              >
                開始する
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setConfirmRestart(false)}
              >
                キャンセル
              </button>
            </div>
          </div>
        ) : null}

        <div className="ai-order-messages" aria-live="polite">
          {messages.length === 0 && !busy ? (
            <div className="ai-order-empty">
              <p>
                {isPurchaseDocumentPage
                  ? '発注番号を入力すると、仕入先・発注日・納期・通貨・商品明細・納品先を左側の発注書へ反映できます。'
                  : '自然言語で受注内容を入力してください。'}
              </p>
              <ul>
                {examplePrompts.map((prompt) => (
                  <li key={prompt}>
                    <button
                      type="button"
                      className="ai-example-button"
                      onClick={() => {
                        setInput(prompt);
                        inputRef.current?.focus();
                      }}
                    >
                      {prompt}
                    </button>
                  </li>
                ))}
              </ul>
              <p className="ai-order-privacy">
                入力文は外部AIへ送信されます。住所・電話・メール・患者/医師・支払・備考・添付ファイルは入力しないでください。業務DBから取得した発注内容はAIへ送信せず、この画面内だけで反映します。
              </p>
            </div>
          ) : null}
          {messages.map((message) => (
            <AiChatMessage key={message.id} message={message} />
          ))}
          {busy ? (
            <div className="ai-order-working" role="status">
              AIが確認しています…
            </div>
          ) : null}
        </div>

        {pendingQuestion ? (
          <AiCandidateChoices
            question={pendingQuestion}
            disabled={busy}
            onSelect={(value) => {
              if (busy) return;
              setInput('');
              void sendMessage(value);
            }}
          />
        ) : null}

        {draft ? (
          <AiOrderDraftCard
            draft={draft}
            status={status}
            orderId={orderId}
            orderNo={orderNo}
            submitting={submitting}
            onApprove={() => void register()}
            onRequestEdit={() => inputRef.current?.focus()}
            onOpenManual={openManual}
          />
        ) : null}


        <footer className="ai-order-input">
          {error ? (
            <div className="ai-order-error" role="alert">
              {error}
            </div>
          ) : null}
          {registerError ? <ErrorAlert error={registerError} /> : null}
          {attachmentError ? <div className="ai-order-error" role="alert">{attachmentError}</div> : null}
          {false && !isPurchaseDocumentPage ? (
            <div
              className="ai-order-dropzone"
              style={{
                border: `1.5px dashed ${dragOver ? '#2563eb' : '#94a3b8'}`,
                borderRadius: 8,
                padding: 10,
                marginBottom: 8,
                background: dragOver ? '#eff6ff' : '#f8fafc',
                fontSize: 12,
              }}
              onDragOver={(event) => { event.preventDefault(); setDragOver(true); }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(event) => {
                event.preventDefault();
                setDragOver(false);
                if (!busy) void handleFiles(event.dataTransfer.files);
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <span>注文書ファイル（PDF・JPEG・PNG・WebP、10MB以下・最大5件）をドロップ</span>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={busy || status === 'completed'}
                  onClick={() => fileInputRef.current?.click()}
                >
                  ファイルを選択
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="application/pdf,image/jpeg,image/png,image/webp"
                  multiple
                  style={{ display: 'none' }}
                  onChange={(event) => {
                    if (event.target.files) void handleFiles(event.target.files);
                  }}
                />
              </div>
              <div className="ai-order-privacy" style={{ marginTop: 4 }}>
                患者情報を含む書類は登録しないでください。原本と抽出結果は処理完了または24時間後に削除され、業務DBへ保存しません。
              </div>
              {attachmentProcessing ? <div role="status">読み取り中…</div> : null}
              {attachments.length > 0 ? (
                <ul style={{ listStyle: 'none', padding: 0, margin: '6px 0 0' }}>
                  {attachments.map((attachment) => (
                    <li key={attachment.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, padding: '2px 0' }}>
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {attachment.fileName}（{Math.ceil(attachment.size / 1024)}KB・
                        {attachment.status === 'extracted' ? '読み取り済' : attachment.status === 'failed' ? '失敗' : '処理中'}）
                        {attachment.extraction?.warnings?.length ? ` ⚠ ${attachment.extraction.warnings.join(' / ')}` : ''}
                      </span>
                      <button type="button" className="btn btn-danger btn-sm" disabled={busy} onClick={() => void removeAttachment(attachment)}>削除</button>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : null}
          <label className="ai-order-input-label" htmlFor="ai-order-input">
            {isPurchaseDocumentPage ? '発注書への反映内容を入力' : '受注内容を入力'}
          </label>
          <textarea
            id="ai-order-input"
            ref={inputRef}
            rows={3}
            value={input}
            disabled={status === 'completed'}
            placeholder={
              status === 'completed'
                ? '登録が完了しました。新しい会話を開始してください。'
                : isPurchaseDocumentPage
                  ? '例：発注番号 po261211-02 の内容を発注書に反映して'
                  : '例：ルラ美容クリニックの渋谷本院へFiora thread Cog 360を50箱、MAIL受注で登録して'
            }
            onChange={(event) => setInput(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== 'Enter' || event.shiftKey) return;
              if (event.nativeEvent.isComposing || event.keyCode === 229) return;
              event.preventDefault();
              submit();
            }}
          />
          <div className="ai-order-input-actions">
            <span className="ai-order-hint">Enterで送信 / Shift+Enterで改行</span>
            {busy ? (
              <button type="button" className="btn btn-danger btn-sm" onClick={() => void abort()}>
                中断
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={!input.trim() || status === 'completed' || attachmentProcessing}
                onClick={submit}
              >
                送信
              </button>
            )}
          </div>
        </footer>
      </aside>
    </>
  );
}

function toCreatePayload(draft: AiOrderDraft): CreateSalesOrderPayload {
  // AIの値を信頼せず、許可フィールドだけを既存APIへ渡す（単価・名称は送らない）。
  return {
    customerId: draft.customerId,
    shipToId: draft.shipToId,
    customerRequestNote: draft.customerRequestNote,
    note: draft.note,
    salesRep: draft.salesRep ?? null,
    orderChannel: draft.orderChannel,
    dealType: draft.dealType ?? null,
    billingNote: draft.billingNote ?? null,
    lines: draft.lines.map((line) => ({
      productId: line.productId,
      quantity: line.quantity,
      orderUnit: line.orderUnit,
      pieceQty: line.pieceQty ?? undefined,
      productNote: line.productNote ?? undefined,
    })),
  };
}

