import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { PageHeader } from '../components/elements/PageHeader';
import { ErrorAlert, SuccessAlert } from '../components/elements/StateViews';
import {
  createBillingAccount,
  createMedicalCorporation,
  getBillingAccount,
  getBillingAccounts,
  getMedicalCorporations,
} from '../features/master/api/masterApi';

const ADDRESSEE_LABEL: Record<string, string> = {
  billing_name: '請求先名',
  corporation: '医療法人名',
  clinic: '院名',
};

/** 顧客階層の最上位となる請求先と、補助的な医療法人情報を管理する画面。 */
export function BillingHierarchyPage() {
  const queryClient = useQueryClient();
  const [selectedAccountId, setSelectedAccountId] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [corporationForm, setCorporationForm] = useState({ corporationCode: '', corporationName: '' });
  const [accountForm, setAccountForm] = useState({
    billingCode: '',
    billingName: '',
    billingCycle: 'per_order' as 'per_order' | 'monthly',
    closingDay: '',
    invoiceAddresseeType: 'billing_name' as 'billing_name' | 'corporation' | 'clinic',
  });

  const accountsQuery = useQuery({ queryKey: ['billing-accounts'], queryFn: () => getBillingAccounts() });
  const corporationsQuery = useQuery({ queryKey: ['medical-corporations'], queryFn: () => getMedicalCorporations() });
  const detailQuery = useQuery({
    queryKey: ['billing-account', selectedAccountId],
    queryFn: () => getBillingAccount(selectedAccountId),
    enabled: Boolean(selectedAccountId),
  });

  const createCorporationMutation = useMutation({
    mutationFn: () => createMedicalCorporation({
      corporationCode: corporationForm.corporationCode,
      corporationName: corporationForm.corporationName,
    }),
    onSuccess: async (corporation) => {
      setMessage(`医療法人 ${corporation.corporationName} を登録しました`);
      setError(null);
      setCorporationForm({ corporationCode: '', corporationName: '' });
      await queryClient.invalidateQueries({ queryKey: ['medical-corporations'] });
    },
    onError: setError,
  });
  const createAccountMutation = useMutation({
    mutationFn: () => createBillingAccount({
      billingCode: accountForm.billingCode,
      billingName: accountForm.billingName,
      billingCycle: accountForm.billingCycle,
      closingDay: accountForm.closingDay ? Number(accountForm.closingDay) : null,
      invoiceAddresseeType: accountForm.invoiceAddresseeType,
    }),
    onSuccess: async (account) => {
      setMessage(`請求先 ${account.billingName} を登録しました`);
      setError(null);
      setAccountForm({ billingCode: '', billingName: '', billingCycle: 'per_order', closingDay: '', invoiceAddresseeType: 'billing_name' });
      await queryClient.invalidateQueries({ queryKey: ['billing-accounts'] });
    },
    onError: setError,
  });

  return (
    <main className="page">
      <PageHeader
        eyebrow="BILLING HIERARCHY"
        title="請求先の管理"
        description="顧客階層の最上位となる請求先を管理します。医療法人情報は請求書の宛名に使用する補助情報で、階層には含まれません。"
        showDate={false}
        actions={<Link to="/customers" className="btn btn-secondary">顧客一覧へ</Link>}
      />
      {message ? <SuccessAlert message={message} onDismiss={() => setMessage(null)} /> : null}
      {error ? <ErrorAlert error={error} /> : null}
      <section className="card card-pad">
        <h2 className="section-title">医療法人情報（任意）</h2>
        <p className="subtle">請求書の宛名候補として使う法人情報です。顧客階層の親子関係には使用しません。</p>
        <div className="form-grid three">
          <div className="field"><label htmlFor="corporationCode">医療法人コード</label><input id="corporationCode" value={corporationForm.corporationCode} onChange={(e) => setCorporationForm({ ...corporationForm, corporationCode: e.target.value })} /></div>
          <div className="field"><label htmlFor="corporationName">医療法人名</label><input id="corporationName" value={corporationForm.corporationName} onChange={(e) => setCorporationForm({ ...corporationForm, corporationName: e.target.value })} /></div>
          <div className="field" style={{ alignSelf: 'end' }}>
            <button type="button" className="btn btn-primary" disabled={!corporationForm.corporationCode || !corporationForm.corporationName || createCorporationMutation.isPending} onClick={() => createCorporationMutation.mutate()}>医療法人を登録</button>
          </div>
        </div>
        <div className="table-wrap" style={{ marginTop: 12 }}>
          <table className="data-table">
            <thead><tr><th>コード</th><th>医療法人名</th><th>住所</th></tr></thead>
            <tbody>
              {(corporationsQuery.data?.items ?? []).map((corporation) => (
                <tr key={corporation.id}>
                  <td className="mono">{corporation.corporationCode}</td>
                  <td>{corporation.corporationName}</td>
                  <td>{corporation.address ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="card card-pad" style={{ marginTop: 16 }}>
        <h2 className="section-title">請求先</h2>
        <div className="form-grid three">
          <div className="field"><label htmlFor="billingCode">請求先コード</label><input id="billingCode" value={accountForm.billingCode} onChange={(e) => setAccountForm({ ...accountForm, billingCode: e.target.value })} /></div>
          <div className="field"><label htmlFor="billingName">請求先名（請求書宛名）</label><input id="billingName" value={accountForm.billingName} onChange={(e) => setAccountForm({ ...accountForm, billingName: e.target.value })} /></div>
          <div className="field"><label htmlFor="billingCycle">請求サイクル</label><select id="billingCycle" value={accountForm.billingCycle} onChange={(e) => setAccountForm({ ...accountForm, billingCycle: e.target.value as 'per_order' | 'monthly' })}><option value="per_order">都度請求</option><option value="monthly">月締め</option></select></div>
          <div className="field"><label htmlFor="closingDay">締め日（月締め時必須）</label><input id="closingDay" type="number" min={1} max={31} value={accountForm.closingDay} onChange={(e) => setAccountForm({ ...accountForm, closingDay: e.target.value })} /></div>
          <div className="field"><label htmlFor="addresseeType">請求書宛名の種別</label><select id="addresseeType" value={accountForm.invoiceAddresseeType} onChange={(e) => setAccountForm({ ...accountForm, invoiceAddresseeType: e.target.value as 'billing_name' | 'corporation' | 'clinic' })}><option value="billing_name">請求先名</option><option value="corporation">医療法人名</option><option value="clinic">院名</option></select></div>
          <div className="field" style={{ alignSelf: 'end' }}>
            <button type="button" className="btn btn-primary" disabled={!accountForm.billingCode || !accountForm.billingName || createAccountMutation.isPending} onClick={() => createAccountMutation.mutate()}>請求先を登録</button>
          </div>
        </div>
        <div className="table-wrap" style={{ marginTop: 12 }}>
          <table className="data-table">
            <thead><tr><th>コード</th><th>請求先名</th><th>サイクル</th><th>締め日</th><th>宛名種別</th><th /></tr></thead>
            <tbody>
              {(accountsQuery.data?.items ?? []).map((account) => (
                <tr key={account.id}>
                  <td className="mono">{account.billingCode}</td>
                  <td>{account.billingName}</td>
                  <td>{account.billingCycle === 'monthly' ? '月締め' : '都度請求'}</td>
                  <td>{account.closingDay ?? '—'}</td>
                  <td>{ADDRESSEE_LABEL[account.invoiceAddresseeType] ?? account.invoiceAddresseeType}</td>
                  <td className="align-right"><div className="btn-row"><Link className="btn btn-secondary btn-sm" to={`/billing-accounts/${account.id}`}>詳細・編集</Link><button type="button" className="btn btn-secondary btn-sm" onClick={() => setSelectedAccountId(account.id)}>所属院を確認</button></div></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {detailQuery.data ? (
          <div style={{ marginTop: 16 }}>
            <h3 className="section-title">{detailQuery.data.billingName} に所属する院</h3>
            {detailQuery.data.customers?.length ? (
              <div className="table-wrap">
                <table className="data-table">
                  <thead><tr><th>院コード</th><th>院名</th><th>医療法人</th><th>有効期間</th></tr></thead>
                  <tbody>
                    {detailQuery.data.customers.map((clinic) => (
                      <tr key={clinic.customerId}>
                        <td className="mono">{clinic.customerCode}</td>
                        <td><Link to={`/customers/${clinic.customerId}`}>{clinic.clinicName}</Link></td>
                        <td>{clinic.medicalCorporationName ?? '—'}</td>
                        <td>{clinic.validFrom} 〜 {clinic.validTo ?? '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : <p className="subtle">現在有効な院の割当はありません。</p>}
          </div>
        ) : null}
      </section>
    </main>
  );
}
