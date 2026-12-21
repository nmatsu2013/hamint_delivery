import { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ErrorAlert, LoadingState, SuccessAlert } from '../components/elements/StateViews';
import {
  createPurchaseOrderDocument,
  getPurchaseOrderDocument,
  getPurchaseOrderDocumentSource,
  updatePurchaseOrderDocument,
} from '../features/purchaseOrderDocuments/api/purchaseOrderDocumentsApi';
import { todayInputValue } from '../lib/format';
import type { PurchaseOrderDocumentPayload } from '../types/api';
import { completeAiOrder } from '../features/aiOrder/api/aiOrderApi';
import {
  useAiOrderStore,
  useAiPurchaseOrderDocumentHandoffStore,
} from '../features/aiOrder/store/aiOrderStore';

interface EditableLine {
  key: string;
  productName: string;
  productCode: string;
  quantity: string;
  unitPrice: string;
  lineNote: string;
}

function newLine(): EditableLine {
  return { key: crypto.randomUUID(), productName: '', productCode: '', quantity: '1', unitPrice: '0', lineNote: '' };
}

function initialForm(): PurchaseOrderDocumentPayload {
  return {
    status: '下書き',
    sourcePurchaseOrderNo: null,
    orderDate: todayInputValue(),
    shippingDate: null,
    reservationDate: null,
    currency: 'USD',
    supplierName: '',
    supplierContact: null,
    supplierTel: null,
    recipientCompany: '',
    recipientName: '',
    recipientAddress: '',
    recipientTel: '',
    issuerName: 'HAMINT PTE. LTD.',
    issuerContact: '',
    issuerTel: '',
    introduction: '下記の通り、注文いたします。',
    note: '',
    lines: [],
  };
}

export function PurchaseOrderDocumentEditorPage() {
  const { id } = useParams();
  const editing = Boolean(id);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [form, setForm] = useState<PurchaseOrderDocumentPayload>(initialForm);
  const [lines, setLines] = useState<EditableLine[]>([newLine()]);
  const [error, setError] = useState<unknown>(null);
  const [aiAppliedMessage, setAiAppliedMessage] = useState<string | null>(null);
  const [linkedSalesOrderNo, setLinkedSalesOrderNo] = useState<string | null>(null);
  const aiAppliedRef = useRef(false);
  const aiPurchaseDocumentDraft = useAiPurchaseOrderDocumentHandoffStore((state) => state.draft);
  const clearAiPurchaseDocumentDraft = useAiPurchaseOrderDocumentHandoffStore((state) => state.clear);

  const documentQuery = useQuery({
    queryKey: ['purchase-order-document', id],
    queryFn: () => getPurchaseOrderDocument(id!),
    enabled: editing,
  });

  useEffect(() => {
    const document = documentQuery.data;
    if (!document || aiAppliedRef.current) return;
    setForm({
      status: document.status,
      sourcePurchaseOrderNo: document.sourcePurchaseOrderNo,
      orderDate: document.orderDate,
      shippingDate: document.shippingDate,
      reservationDate: document.reservationDate,
      currency: document.currency,
      supplierName: document.supplierName,
      supplierContact: document.supplierContact,
      supplierTel: document.supplierTel,
      recipientCompany: document.recipientCompany,
      recipientName: document.recipientName,
      recipientAddress: document.recipientAddress,
      recipientTel: document.recipientTel,
      issuerName: document.issuerName,
      issuerContact: document.issuerContact,
      issuerTel: document.issuerTel,
      introduction: document.introduction,
      note: document.note,
      lines: [],
    });
    setLines(document.lines.map((line) => ({
      key: line.id,
      productName: line.productName,
      productCode: line.productCode ?? '',
      quantity: String(line.quantity),
      unitPrice: String(line.unitPrice),
      lineNote: line.lineNote ?? '',
    })));
    setLinkedSalesOrderNo(document.salesOrderNo);
  }, [documentQuery.data]);

  useEffect(() => {
    const draft = aiPurchaseDocumentDraft;
    if (!draft) return;
    aiAppliedRef.current = true;
    setForm((current) => ({
      ...current,
      status: '下書き',
      sourcePurchaseOrderNo: draft.sourcePurchaseOrderNo ?? null,
      orderDate: draft.orderDate,
      shippingDate:
        draft.shippingDate === undefined ? current.shippingDate : draft.shippingDate,
      reservationDate:
        draft.reservationDate === undefined ? current.reservationDate : draft.reservationDate,
      currency: draft.currency,
      supplierName: draft.supplierName,
      supplierContact:
        draft.supplierContact === undefined ? current.supplierContact : draft.supplierContact,
      supplierTel: draft.supplierTel === undefined ? current.supplierTel : draft.supplierTel,
      recipientCompany:
        draft.recipientCompany === undefined ? current.recipientCompany : draft.recipientCompany,
      recipientName:
        draft.recipientName === undefined ? current.recipientName : draft.recipientName,
      recipientAddress:
        draft.recipientAddress === undefined ? current.recipientAddress : draft.recipientAddress,
      recipientTel:
        draft.recipientTel === undefined ? current.recipientTel : draft.recipientTel,
      note: draft.note === undefined ? current.note : draft.note,
    }));
    setLines(
      draft.lines.map((line) => ({
        key: crypto.randomUUID(),
        productName: line.productName,
        productCode: line.productCode ?? '',
        quantity: String(line.quantity),
        unitPrice: String(line.unitPrice),
        lineNote: line.lineNote ?? '',
      })),
    );
    setError(null);
    setAiAppliedMessage(
      draft.sourcePurchaseOrderNo
        ? `発注 ${draft.sourcePurchaseOrderNo} の内容をAIから反映しました。内容を確認して保存してください。`
        : 'AIから発注内容を反映しました。内容を確認して保存してください。',
    );
    if (draft.sourcePurchaseOrderNo) {
      void getPurchaseOrderDocumentSource(draft.sourcePurchaseOrderNo)
        .then((source) => {
          setLinkedSalesOrderNo(source.salesOrderNo);
          setForm((current) => ({
            ...current,
            sourcePurchaseOrderNo: source.sourcePurchaseOrderNo,
            recipientCompany: source.recipientCompany,
            recipientName: source.recipientName,
            recipientAddress: source.recipientAddress,
            recipientTel: source.recipientTel,
          }));
        })
        .catch(() => {
          // 紐付け先が見つからない場合も、AIが反映した内容はそのまま編集できる。
        });
    }
    clearAiPurchaseDocumentDraft();
  }, [aiPurchaseDocumentDraft, clearAiPurchaseDocumentDraft]);

  const totalAmount = useMemo(
    () => lines.reduce((sum, line) => sum + (Number(line.quantity) || 0) * (Number(line.unitPrice) || 0), 0),
    [lines],
  );
  const money = (amount: number) => new Intl.NumberFormat('ja-JP', { style: 'currency', currency: form.currency || 'JPY' }).format(amount);

  const saveMutation = useMutation({
    mutationFn: async () => {
      const validLines = lines.filter((line) => line.productName.trim());
      if (!form.supplierName.trim()) throw new Error('宛先を入力してください');
      if (!form.issuerName.trim()) throw new Error('発行元を入力してください');
      if (validLines.length === 0) throw new Error('明細を1件以上入力してください');
      const payload: PurchaseOrderDocumentPayload = {
        ...form,
        currency: form.currency.toUpperCase(),
        lines: validLines.map((line) => ({
          productName: line.productName.trim(),
          productCode: line.productCode.trim() || null,
          quantity: Number(line.quantity),
          unitPrice: Number(line.unitPrice),
          lineNote: line.lineNote.trim() || null,
        })),
      };
      if (payload.lines.some((line) => !Number.isFinite(line.quantity) || line.quantity <= 0)) throw new Error('数量は0より大きい値を入力してください');
      if (payload.lines.some((line) => !Number.isFinite(line.unitPrice) || line.unitPrice < 0)) throw new Error('単価は0以上で入力してください');
      return editing ? updatePurchaseOrderDocument(id!, payload) : createPurchaseOrderDocument(payload);
    },
    onSuccess: async (document) => {
      void queryClient.invalidateQueries({ queryKey: ['purchase-order-documents'] });
      const aiOrder = useAiOrderStore.getState();
      if (aiAppliedRef.current && aiOrder.sessionId && aiOrder.status === 'awaiting_approval') {
        aiOrder.setOrderResult(document.id, document.documentNo);
        aiOrder.setStatus('completed');
        try {
          const snapshot = await completeAiOrder({
            sessionId: aiOrder.sessionId,
            orderId: document.id,
            orderNo: document.documentNo,
          });
          useAiOrderStore.getState().hydrate(snapshot);
        } catch {
          // 発注書の保存は完了しているため、画面上は完了状態を維持する。
          useAiOrderStore.getState().setStatus('completed');
        }
      }
      navigate('/purchase-documents');
    },
    onError: (caught) => setError(caught),
  });

  const updateLine = (index: number, partial: Partial<EditableLine>) => {
    setLines((current) => current.map((line, lineIndex) => lineIndex === index ? { ...line, ...partial } : line));
  };

  if (editing && documentQuery.isLoading) return <main className="page"><LoadingState /></main>;

  return (
    <main className="page purchase-document-editor-page">
      <div className="purchase-document-editor-toolbar">
        <div>
          <div className="eyebrow">PURCHASE ORDER</div>
          <h1 className="page-title">{editing ? '発注書を編集' : '発注書を新規作成'}</h1>
          <p className="page-description">各項目を入力して保存してください。金額は自動計算されます。</p>
        </div>
        <div className="btn-row">
          <Link className="btn btn-secondary" to="/purchase-documents">キャンセル</Link>
          <button type="button" className="btn btn-secondary purchase-document-print" onClick={() => window.print()}>印刷</button>
          <button type="button" className="btn btn-primary" disabled={saveMutation.isPending} onClick={() => { setError(null); saveMutation.mutate(); }}>
            {saveMutation.isPending ? '保存中…' : '保存する'}
          </button>
        </div>
      </div>
      {documentQuery.isError ? <ErrorAlert error={documentQuery.error} /> : null}
      {error ? <ErrorAlert error={error} /> : null}
      {aiAppliedMessage ? (
        <SuccessAlert message={aiAppliedMessage} onDismiss={() => setAiAppliedMessage(null)} />
      ) : null}

      <section className="purchase-document-sheet" aria-label="発注書入力フォーム">
        <div className="purchase-document-title-row">
          <div className="purchase-document-title">発 注 書</div>
          <div className="purchase-document-number">
            <span>発注書番号</span>
            <strong>{documentQuery.data?.documentNo ?? '保存時に自動採番'}</strong>
          </div>
        </div>

        <div className="purchase-document-parties">
          <div className="purchase-document-party-block">
            <label className="purchase-document-field purchase-document-field-primary"><span className="purchase-document-field-label">宛先 <em>必須</em></span><input value={form.supplierName} onChange={(e) => setForm({ ...form, supplierName: e.target.value })} /></label>
            <label className="purchase-document-field"><span className="purchase-document-field-label">ご担当者</span><input value={form.supplierContact ?? ''} onChange={(e) => setForm({ ...form, supplierContact: e.target.value })} /></label>
            <label className="purchase-document-field"><span className="purchase-document-field-label">電話番号</span><input value={form.supplierTel ?? ''} onChange={(e) => setForm({ ...form, supplierTel: e.target.value })} /></label>
          </div>
          <div className="purchase-document-party-block issuer">
            <label className="purchase-document-field purchase-document-field-primary"><span className="purchase-document-field-label">発行元 <em>必須</em></span><input value={form.issuerName} onChange={(e) => setForm({ ...form, issuerName: e.target.value })} /></label>
            <label className="purchase-document-field"><span className="purchase-document-field-label">担当者</span><input value={form.issuerContact ?? ''} onChange={(e) => setForm({ ...form, issuerContact: e.target.value })} /></label>
            <label className="purchase-document-field"><span className="purchase-document-field-label">電話番号</span><input value={form.issuerTel ?? ''} onChange={(e) => setForm({ ...form, issuerTel: e.target.value })} /></label>
          </div>
        </div>

        <div className="purchase-document-date-grid">
          <label className="purchase-document-field"><span className="purchase-document-field-label">発注日</span><input type="date" value={form.orderDate} onChange={(e) => setForm({ ...form, orderDate: e.target.value })} /></label>
          <label className="purchase-document-field"><span className="purchase-document-field-label">出荷予定日</span><input className={form.shippingDate ? undefined : 'is-empty'} type="date" value={form.shippingDate ?? ''} onChange={(e) => setForm({ ...form, shippingDate: e.target.value || null })} /></label>
          <label className="purchase-document-field"><span className="purchase-document-field-label">納品希望日</span><input className={form.reservationDate ? undefined : 'is-empty'} type="date" value={form.reservationDate ?? ''} onChange={(e) => setForm({ ...form, reservationDate: e.target.value || null })} /></label>
          <label className="purchase-document-field"><span className="purchase-document-field-label">通貨</span><input value={form.currency} maxLength={3} onChange={(e) => setForm({ ...form, currency: e.target.value.toUpperCase() })} /></label>
        </div>

        <div className="purchase-document-delivery">
          <div className="purchase-document-section-label">納品先</div>
          <div className="purchase-document-delivery-fields">
            {linkedSalesOrderNo ? (
              <div className="purchase-document-linked-order">紐付け受注：<strong>{linkedSalesOrderNo}</strong></div>
            ) : null}
            <label className="purchase-document-field purchase-document-field-primary"><span className="purchase-document-field-label">会社・クリニック名</span><input value={form.recipientCompany ?? ''} onChange={(e) => setForm({ ...form, recipientCompany: e.target.value })} /></label>
            <label className="purchase-document-field"><span className="purchase-document-field-label">受取人</span><input value={form.recipientName ?? ''} onChange={(e) => setForm({ ...form, recipientName: e.target.value })} /></label>
            <label className="purchase-document-field wide"><span className="purchase-document-field-label">住所</span><textarea rows={2} value={form.recipientAddress ?? ''} onChange={(e) => setForm({ ...form, recipientAddress: e.target.value })} /></label>
            <label className="purchase-document-field"><span className="purchase-document-field-label">電話番号</span><input value={form.recipientTel ?? ''} onChange={(e) => setForm({ ...form, recipientTel: e.target.value })} /></label>
          </div>
        </div>

        <label className="purchase-document-introduction"><input value={form.introduction} onChange={(e) => setForm({ ...form, introduction: e.target.value })} /></label>

        <div className="purchase-document-lines-wrap">
          <table className="purchase-document-lines">
            <thead><tr><th>No.</th><th>品名・仕様</th><th>品番</th><th>数量</th><th>単価（{form.currency}）</th><th>金額（{form.currency}）</th><th aria-label="削除" /></tr></thead>
            <tbody>
              {lines.map((line, index) => (
                <tr key={line.key}>
                  <td>{index + 1}</td>
                  <td><input aria-label={`${index + 1}行目の品名`} value={line.productName} onChange={(e) => updateLine(index, { productName: e.target.value })} /><input className="line-note" aria-label={`${index + 1}行目の仕様`} value={line.lineNote} onChange={(e) => updateLine(index, { lineNote: e.target.value })} /></td>
                  <td><input aria-label={`${index + 1}行目の品番`} value={line.productCode} onChange={(e) => updateLine(index, { productCode: e.target.value })} /></td>
                  <td><input aria-label={`${index + 1}行目の数量`} type="number" min="0.01" step="0.01" value={line.quantity} onChange={(e) => updateLine(index, { quantity: e.target.value })} /></td>
                  <td><input aria-label={`${index + 1}行目の単価`} type="number" min="0" step="0.01" value={line.unitPrice} onChange={(e) => updateLine(index, { unitPrice: e.target.value })} /></td>
                  <td className="line-amount">{money((Number(line.quantity) || 0) * (Number(line.unitPrice) || 0))}</td>
                  <td><button type="button" className="purchase-document-remove-line" disabled={lines.length === 1} aria-label={`${index + 1}行目を削除`} onClick={() => setLines((current) => current.filter((_, lineIndex) => lineIndex !== index))}>×</button></td>
                </tr>
              ))}
            </tbody>
            <tfoot><tr><th colSpan={5}>合計</th><td>{money(totalAmount)}</td><td /></tr></tfoot>
          </table>
        </div>
        <button type="button" className="purchase-document-add-line" disabled={lines.length >= 15} onClick={() => setLines((current) => [...current, newLine()])}>＋ 明細を追加</button>

        <div className="purchase-document-note">
          <div className="purchase-document-section-label">備考</div>
          <textarea rows={4} value={form.note ?? ''} onChange={(e) => setForm({ ...form, note: e.target.value })} />
        </div>
      </section>

      <div className="purchase-document-bottom-actions">
        <Link className="btn btn-secondary" to="/purchase-documents">キャンセル</Link>
        <button type="button" className="btn btn-secondary purchase-document-print" onClick={() => window.print()}>印刷</button>
        <button type="button" className="btn btn-primary" disabled={saveMutation.isPending} onClick={() => { setError(null); saveMutation.mutate(); }}>{saveMutation.isPending ? '保存中…' : '保存する'}</button>
      </div>
    </main>
  );
}
