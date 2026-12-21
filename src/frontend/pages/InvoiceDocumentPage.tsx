import { useQuery } from '@tanstack/react-query';
import { useParams } from 'react-router-dom';
import { ErrorAlert, LoadingState } from '../components/elements/StateViews';
import { getInvoiceDocument } from '../features/billing/api/billingApi';
import { formatCurrency, formatDate } from '../lib/format';

/** A4縦の請求書印刷ページ。スナップショットのみ表示し、マスタ変更の影響を受けない。 */
export function InvoiceDocumentPage() {
  const { invoiceId = '', documentId = '' } = useParams();
  const query = useQuery({
    queryKey: ['invoice-document', invoiceId, documentId],
    queryFn: () => getInvoiceDocument(invoiceId, documentId),
    enabled: Boolean(invoiceId && documentId),
  });

  if (query.isLoading) return <LoadingState />;
  if (query.isError) return <div style={{ padding: 24 }}><ErrorAlert error={query.error} /></div>;
  const document = query.data;
  if (!document) return null;
  const s = document.snapshot;

  return (
    <main style={{ background: '#eef2f7', minHeight: '100vh', padding: 24 }}>
      <style>{`
        @media print {
          @page { size: A4 portrait; margin: 16mm; }
          body { background: #fff !important; }
          .invoice-no-print { display: none !important; }
          .invoice-print-sheet { box-shadow: none !important; margin: 0 !important; width: auto !important; }
        }
      `}</style>
      <div className="invoice-no-print" style={{ maxWidth: 820, margin: '0 auto 12px', display: 'flex', justifyContent: 'space-between' }}>
        <button type="button" className="btn btn-secondary" onClick={() => window.close()}>閉じる</button>
        <button type="button" className="btn btn-primary" onClick={() => window.print()}>印刷</button>
      </div>
      <article className="invoice-print-sheet" style={{ width: 820, margin: '0 auto', background: '#fff', padding: 40, boxShadow: '0 2px 12px rgba(0,0,0,.12)', color: '#111' }}>
        <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <div>
            <h1 style={{ fontSize: 28, margin: 0 }}>請求書</h1>
            <p style={{ margin: '6px 0 0' }}>版番号：v{document.versionNo}</p>
          </div>
          <dl style={{ textAlign: 'right', fontSize: 14, margin: 0 }}>
            <div><dt style={{ display: 'inline', fontWeight: 700 }}>請求番号：</dt><dd style={{ display: 'inline', margin: 0 }}>{s.invoiceNo}</dd></div>
            <div><dt style={{ display: 'inline', fontWeight: 700 }}>請求日：</dt><dd style={{ display: 'inline', margin: 0 }}>{formatDate(s.invoiceDate)}</dd></div>
            <div><dt style={{ display: 'inline', fontWeight: 700 }}>支払期限：</dt><dd style={{ display: 'inline', margin: 0 }}>{formatDate(s.dueDate)}</dd></div>
            {s.billingMonth ? <div><dt style={{ display: 'inline', fontWeight: 700 }}>対象月：</dt><dd style={{ display: 'inline', margin: 0 }}>{s.billingMonth.slice(0, 7)}</dd></div> : null}
          </dl>
        </header>
        <section style={{ marginTop: 28 }}>
          <div style={{ fontSize: 20, fontWeight: 700, borderBottom: '1px solid #333', paddingBottom: 6 }}>{s.addresseeName} 御中</div>
          <div style={{ marginTop: 8, fontSize: 13, lineHeight: 1.7 }}>
            {s.addresseePostalCode ? <div>〒{s.addresseePostalCode}</div> : null}
            {s.addresseeAddress ? <div>{s.addresseeAddress}</div> : null}
            {s.addresseeEmail ? <div>{s.addresseeEmail}</div> : null}
            {s.paymentTerms ? <div>支払条件：{s.paymentTerms}</div> : null}
          </div>
        </section>

        <section style={{ marginTop: 20, textAlign: 'right' }}>
          <span style={{ fontSize: 14 }}>ご請求金額（税込）</span>
          <strong style={{ fontSize: 30, marginLeft: 12 }}>{formatCurrency(s.total, s.currency)}</strong>
        </section>

        {s.orderNos.length > 0 ? <p style={{ fontSize: 13 }}>対象受注番号：{s.orderNos.join(' / ')}</p> : null}

        <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: 20, fontSize: 14 }}>
          <thead>
            <tr>
              {['品名', '数量', '単価', '金額'].map((label, index) => (
                <th key={label} style={{ borderBottom: '2px solid #333', padding: '8px 6px', textAlign: index === 0 ? 'left' : 'right' }}>{label}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {s.lines.map((line, index) => (
              <tr key={`${line.productName}-${index}`}>
                <td style={{ borderBottom: '1px solid #ddd', padding: '8px 6px' }}>{line.productName}</td>
                <td style={{ borderBottom: '1px solid #ddd', padding: '8px 6px', textAlign: 'right' }}>{line.quantity}</td>
                <td style={{ borderBottom: '1px solid #ddd', padding: '8px 6px', textAlign: 'right' }}>{formatCurrency(line.unitPrice, line.currency)}</td>
                <td style={{ borderBottom: '1px solid #ddd', padding: '8px 6px', textAlign: 'right' }}>{formatCurrency(line.amount, line.currency)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <div style={{ marginTop: 16, marginLeft: 'auto', width: 320, fontSize: 14 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', padding: '4px 0' }}><span>小計</span><span>{formatCurrency(s.subtotal, s.currency)}</span></div>
          <div style={{ display: 'flex', justifyContent: 'space-between', padding: '4px 0' }}><span>送料・値引き</span><span>{formatCurrency(s.shippingAndDiscount, s.currency)}</span></div>
          <div style={{ display: 'flex', justifyContent: 'space-between', padding: '4px 0' }}><span>消費税等</span><span>{formatCurrency(s.tax, s.currency)}</span></div>
          <div style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 0', borderTop: '2px solid #333', fontWeight: 700, fontSize: 16 }}><span>合計</span><span>{formatCurrency(s.total, s.currency)}</span></div>
        </div>

        {s.note ? <section style={{ marginTop: 24, fontSize: 13 }}><strong>備考</strong><p style={{ margin: '4px 0' }}>{s.note}</p></section> : null}
        <footer style={{ marginTop: 32, fontSize: 12, color: '#555' }}>
          帳票生成日時：{new Date(document.generatedAt).toLocaleString('ja-JP')}
        </footer>
      </article>
    </main>
  );
}
