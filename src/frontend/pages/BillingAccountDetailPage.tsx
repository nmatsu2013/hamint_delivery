import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import { PageHeader } from '../components/elements/PageHeader';
import { ErrorAlert, LoadingState, SuccessAlert } from '../components/elements/StateViews';
import { getBillingAccount, updateBillingAccount } from '../features/master/api/masterApi';
import type { BillingAccount } from '../types/api';

type BillingAccountForm = Pick<
  BillingAccount,
  | 'billingCode'
  | 'billingName'
  | 'billingNameKana'
  | 'contactName'
  | 'tel'
  | 'email'
  | 'postalCode'
  | 'address'
  | 'billingCycle'
  | 'closingDay'
  | 'paymentTerms'
  | 'invoiceAddresseeType'
  | 'note'
>;

const emptyForm: BillingAccountForm = {
  billingCode: '',
  billingName: '',
  billingNameKana: null,
  contactName: null,
  tel: null,
  email: null,
  postalCode: null,
  address: null,
  billingCycle: 'per_order',
  closingDay: null,
  paymentTerms: null,
  invoiceAddresseeType: 'billing_name',
  note: null,
};

const valueOrDash = (value: string | number | null) => value === null || value === '' ? '—' : value;

export function BillingAccountDetailPage() {
  const { billingAccountId = '' } = useParams();
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState<BillingAccountForm>(emptyForm);
  const [message, setMessage] = useState<string | null>(null);

  const accountQuery = useQuery({
    queryKey: ['billing-account', billingAccountId],
    queryFn: () => getBillingAccount(billingAccountId),
    enabled: Boolean(billingAccountId),
  });

  useEffect(() => {
    const account = accountQuery.data;
    if (!account || editing) return;
    setForm({
      billingCode: account.billingCode,
      billingName: account.billingName,
      billingNameKana: account.billingNameKana,
      contactName: account.contactName,
      tel: account.tel,
      email: account.email,
      postalCode: account.postalCode,
      address: account.address,
      billingCycle: account.billingCycle,
      closingDay: account.closingDay,
      paymentTerms: account.paymentTerms,
      invoiceAddresseeType: account.invoiceAddresseeType,
      note: account.note,
    });
  }, [accountQuery.data, editing]);

  const saveMutation = useMutation({
    mutationFn: () => updateBillingAccount(billingAccountId, {
      ...form,
      billingCode: form.billingCode.trim(),
      billingName: form.billingName.trim(),
      billingNameKana: form.billingNameKana?.trim() || null,
      contactName: form.contactName?.trim() || null,
      tel: form.tel?.trim() || null,
      email: form.email?.trim() || null,
      postalCode: form.postalCode?.trim() || null,
      address: form.address?.trim() || null,
      paymentTerms: form.paymentTerms?.trim() || null,
      note: form.note?.trim() || null,
    }),
    onSuccess: async () => {
      setEditing(false);
      setMessage('請求先情報を更新しました');
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['billing-account', billingAccountId] }),
        queryClient.invalidateQueries({ queryKey: ['billing-accounts'] }),
        queryClient.invalidateQueries({ queryKey: ['customer-hierarchy'] }),
      ]);
    },
  });

  if (accountQuery.isLoading) return <main className="page"><LoadingState /></main>;
  if (accountQuery.isError || !accountQuery.data) {
    return <main className="page"><ErrorAlert error={accountQuery.error ?? '請求先が見つかりません'} /></main>;
  }
  const account = accountQuery.data;
  const cancelEdit = () => {
    setForm({
      billingCode: account.billingCode,
      billingName: account.billingName,
      billingNameKana: account.billingNameKana,
      contactName: account.contactName,
      tel: account.tel,
      email: account.email,
      postalCode: account.postalCode,
      address: account.address,
      billingCycle: account.billingCycle,
      closingDay: account.closingDay,
      paymentTerms: account.paymentTerms,
      invoiceAddresseeType: account.invoiceAddresseeType,
      note: account.note,
    });
    setEditing(false);
  };

  return (
    <main className="page medical-page billing-account-detail-page">
      <PageHeader
        eyebrow="BILLING ACCOUNT"
        title="請求先詳細"
        description="請求先の連絡先と請求条件を確認・編集します。"
        showDate={false}
        actions={(
          <div className="btn-row">
            <Link to="/customers" className="btn btn-secondary">顧客一覧へ</Link>
            {!editing ? <button type="button" className="btn btn-primary" onClick={() => setEditing(true)}>編集する</button> : null}
          </div>
        )}
      />
      {message ? <SuccessAlert message={message} onDismiss={() => setMessage(null)} /> : null}
      {saveMutation.isError ? <ErrorAlert error={saveMutation.error} /> : null}

      <section className="card card-pad billing-account-detail-card">
        <div className="billing-account-detail-heading">
          <div><span>請求先コード</span><strong>{account.billingCode}</strong></div>
          <span className="status-badge is-active">有効</span>
        </div>
        {editing ? (
          <div className="billing-account-edit-form">
            <div className="form-grid two">
              <div className="field"><label className="required" htmlFor="billingName">請求先名</label><input id="billingName" value={form.billingName} onChange={(e) => setForm({ ...form, billingName: e.target.value })} /></div>
              <div className="field"><label htmlFor="billingNameKana">請求先名（カナ）</label><input id="billingNameKana" value={form.billingNameKana ?? ''} onChange={(e) => setForm({ ...form, billingNameKana: e.target.value })} /></div>
              <div className="field"><label htmlFor="contactName">ご担当者</label><input id="contactName" value={form.contactName ?? ''} onChange={(e) => setForm({ ...form, contactName: e.target.value })} /></div>
              <div className="field"><label htmlFor="billingTel">電話番号</label><input id="billingTel" type="tel" value={form.tel ?? ''} onChange={(e) => setForm({ ...form, tel: e.target.value })} /></div>
              <div className="field"><label htmlFor="billingEmail">メールアドレス</label><input id="billingEmail" type="email" value={form.email ?? ''} onChange={(e) => setForm({ ...form, email: e.target.value })} /></div>
              <div className="field"><label htmlFor="postalCode">郵便番号</label><input id="postalCode" value={form.postalCode ?? ''} onChange={(e) => setForm({ ...form, postalCode: e.target.value })} /></div>
              <div className="field span-2"><label htmlFor="billingAddress">住所</label><input id="billingAddress" value={form.address ?? ''} onChange={(e) => setForm({ ...form, address: e.target.value })} /></div>
              <div className="field"><label htmlFor="billingCycle">請求サイクル</label><select id="billingCycle" value={form.billingCycle} onChange={(e) => setForm({ ...form, billingCycle: e.target.value as BillingAccount['billingCycle'], closingDay: e.target.value === 'per_order' ? null : form.closingDay })}><option value="per_order">都度請求</option><option value="monthly">月締め</option></select></div>
              <div className="field"><label htmlFor="closingDay">締め日</label><input id="closingDay" type="number" min={1} max={31} disabled={form.billingCycle !== 'monthly'} value={form.closingDay ?? ''} onChange={(e) => setForm({ ...form, closingDay: e.target.value ? Number(e.target.value) : null })} /></div>
              <div className="field"><label htmlFor="paymentTerms">支払条件</label><input id="paymentTerms" value={form.paymentTerms ?? ''} onChange={(e) => setForm({ ...form, paymentTerms: e.target.value })} /></div>
              <div className="field"><label htmlFor="invoiceAddresseeType">請求書宛名</label><select id="invoiceAddresseeType" value={form.invoiceAddresseeType} onChange={(e) => setForm({ ...form, invoiceAddresseeType: e.target.value as BillingAccount['invoiceAddresseeType'] })}><option value="billing_name">請求先名</option><option value="corporation">医療法人名</option><option value="clinic">院名</option></select></div>
              <div className="field span-2"><label htmlFor="billingNote">備考</label><textarea id="billingNote" rows={3} value={form.note ?? ''} onChange={(e) => setForm({ ...form, note: e.target.value })} /></div>
            </div>
            <div className="btn-row billing-account-edit-actions">
              <button type="button" className="btn btn-secondary" onClick={cancelEdit}>キャンセル</button>
              <button type="button" className="btn btn-primary" disabled={!form.billingName.trim() || saveMutation.isPending} onClick={() => saveMutation.mutate()}>{saveMutation.isPending ? '保存中…' : '保存する'}</button>
            </div>
          </div>
        ) : (
          <div className="billing-account-read-grid">
            <div className="billing-account-read-main"><span>請求先名</span><strong>{account.billingName}</strong><small>{valueOrDash(account.billingNameKana)}</small></div>
            <div><span>ご担当者</span><strong>{valueOrDash(account.contactName)}</strong></div>
            <div><span>電話番号</span><strong>{valueOrDash(account.tel)}</strong></div>
            <div><span>メールアドレス</span><strong>{valueOrDash(account.email)}</strong></div>
            <div><span>郵便番号</span><strong>{valueOrDash(account.postalCode)}</strong></div>
            <div className="span-2"><span>住所</span><strong>{valueOrDash(account.address)}</strong></div>
            <div><span>請求サイクル</span><strong>{account.billingCycle === 'monthly' ? `月締め（${account.closingDay ?? '—'}日）` : '都度請求'}</strong></div>
            <div><span>支払条件</span><strong>{valueOrDash(account.paymentTerms)}</strong></div>
            <div className="span-2"><span>備考</span><strong>{valueOrDash(account.note)}</strong></div>
          </div>
        )}
      </section>

      <section className="card card-pad billing-account-customers-card">
        <h2 className="section-title">紐づく顧客</h2>
        {account.customers?.length ? (
          <div className="table-wrap"><table className="data-table"><thead><tr><th>顧客コード</th><th>顧客名</th><th>医療法人</th><th>有効期間</th><th /></tr></thead><tbody>{account.customers.map((customer) => <tr key={customer.customerId}><td>{customer.customerCode}</td><td>{customer.clinicName}</td><td>{customer.medicalCorporationName ?? '—'}</td><td>{customer.validFrom} 〜 {customer.validTo ?? '—'}</td><td className="align-right"><Link className="btn btn-secondary btn-sm" to={`/customers/${customer.customerId}`}>顧客詳細</Link></td></tr>)}</tbody></table></div>
        ) : <p className="subtle">紐づく顧客はありません。</p>}
      </section>
    </main>
  );
}
