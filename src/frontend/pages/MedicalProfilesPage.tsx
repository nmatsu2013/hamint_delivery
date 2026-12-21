import { FormEvent, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useAuthStore } from '../store/authStore';
import type {
  BillingAccount,
  Customer,
  CustomerAddress,
  CustomerAliasKind,
  CustomerInformationHistory,
  CustomerProfile,
  Doctor,
  DoctorInformationHistory,
  ProfileImage,
  ProfileImageType,
} from '../types/api';
import {
  addDoctorImage,
  createCustomer,
  createCustomerAddress,
  createCustomerAlias,
  createCustomerInformationHistory,
  createDoctor,
  createDoctorInformationHistory,
  deleteCustomerAddress,
  deleteCustomerInformationHistory,
  deleteDoctorInformationHistory,
  getBillingAccounts,
  getCustomerHierarchy,
  getCustomerInformationHistories,
  getCustomerProfile,
  getCustomers,
  getDoctor,
  getDoctorInformationHistories,
  getMedicalCorporations,
  updateCustomer,
  updateCustomerAddress,
  updateCustomerBillingAssignment,
  updateCustomerInformationHistory,
  updateDoctor,
  updateDoctorInformationHistory,
} from '../features/master/api/masterApi';
import { SuccessAlert } from '../components/elements/StateViews';
import { useOptions } from '../features/options/api/optionsApi';
import { todayInputValue } from '../lib/format';

const CUSTOMER_ALIAS_KIND_FALLBACKS: Record<CustomerAliasKind, string> = {
  ja: '正式な日本語名',
  kana: 'カナ表記',
  en: '正式な英語名',
  transfer: '振込名義',
  variant: '略称、旧名称、表記ゆれなど上記以外の別名',
};

const CUSTOMER_NAME_PAGE_SIZE = 24;

const emptyDoctor = {
  displayName: '', displayNameKana: '', department: '', email: '', tel: '',
  birthDate: null as string | null, gender: null as Doctor['gender'], address: '',
  profile: '', affiliations: '', qualifications: '', specialty: '', treatmentStyle: '',
  message: '', employeeIdentifier: '', employeeNumber: '', medicalLicenseNo: '', status: '稼働中',
};

const emptyAddress = {
  shipToName: '', postalCode: '', address: '', recipient: '', tel: '', deliveryNote: '', isDefault: false,
};

async function imagePayload(file: File, title: string) {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) throw new Error('JPEG、PNG、WebPの画像を選択してください');
  if (file.size > 5 * 1024 * 1024) throw new Error('画像は1枚5MB以下にしてください');
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('画像を読み込めません'));
    reader.readAsDataURL(file);
  });
  return { title: title || file.name, fileName: file.name, mimeType: file.type, dataBase64: dataUrl.split(',')[1] };
}
function Loading() { return <div className="profile-state">読み込み中…</div>; }
function ErrorView({ message }: { message: string }) { return <div className="profile-state profile-error">{message}</div>; }

function normalizeCustomerSearch(value: string): string {
  return value
    .normalize('NFKC')
    .toLocaleLowerCase('ja')
    .replace(/[ぁ-ゖ]/g, (character) => String.fromCharCode(character.charCodeAt(0) + 0x60))
    .replace(/[\s\-‐‑‒–—―ー・･()（）［］\[\]]/g, '');
}

function ImageGallery({ images, empty }: { images: ProfileImage[]; empty: string }) {
  return images.length ? (
    <div className="profile-gallery">
      {images.map((image) => (
        <figure key={image.id} className="profile-image-card">
          <img src={image.dataUrl} alt={image.title} />
          <figcaption><strong>{image.title}</strong><span>{image.fileName}</span></figcaption>
        </figure>
      ))}
    </div>
  ) : <p className="profile-muted">{empty}</p>;
}
function ImageUploader({ doctorId, onDone }: { doctorId: string; onDone: () => Promise<void> }) {
  const [file, setFile] = useState<File | null>(null);
  const [type, setType] = useState<ProfileImageType>('credential');
  const [busy, setBusy] = useState(false);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!file) return;
    setBusy(true);
    try {
      await addDoctorImage(doctorId, {
        ...(await imagePayload(file, type === 'credential' ? '医師免許証' : file.name)),
        imageType: type,
      });
      setFile(null);
      await onDone();
    } finally {
      setBusy(false);
    }
  };
  return (
    <form className="image-uploader" onSubmit={submit}>
      <select value={type} onChange={(event) => setType(event.target.value as ProfileImageType)}>
        <option value="credential">医師免許証・資格証</option>
        <option value="profile">プロフィール写真</option>
        <option value="document">必要書類</option>
      </select>
      <input type="file" accept="image/jpeg,image/png,image/webp" required onChange={(event) => setFile(event.target.files?.[0] ?? null)} />
      <button className="profile-button" disabled={!file || busy}>{busy ? '送信中…' : '添付する'}</button>
    </form>
  );
}

export function CustomersPage() {
  const [items, setItems] = useState<Customer[]>([]);
  const [billingAccounts, setBillingAccounts] = useState<BillingAccount[]>([]);
  const [addresses, setAddresses] = useState<Record<string, CustomerAddress[]>>({});
  const [query, setQuery] = useState('');
  const [customerNamePage, setCustomerNamePage] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  useEffect(() => {
    getCustomerHierarchy()
      .then((result) => {
        setItems(result.customers);
        setBillingAccounts(result.billingAccounts);
        setAddresses(result.addresses.reduce<Record<string, CustomerAddress[]>>((groups, address) => {
          groups[address.customerId] = [...(groups[address.customerId] ?? []), address];
          return groups;
        }, {}));
      })
      .catch((caught) => setError(caught instanceof Error ? caught.message : '顧客情報を読み込めませんでした'))
      .finally(() => setLoading(false));
  }, []);
  const customerNameCandidates = useMemo(() => {
    const keyword = normalizeCustomerSearch(query.trim());
    return [...items]
      .filter((customer) => !keyword || [customer.clinicName, customer.clinicNameKana, customer.customerCode]
        .some((value) => normalizeCustomerSearch(String(value ?? '')).startsWith(keyword)))
      .sort((left, right) => left.clinicName.localeCompare(right.clinicName, 'ja'));
  }, [items, query]);
  const customerNamePageCount = Math.max(1, Math.ceil(customerNameCandidates.length / CUSTOMER_NAME_PAGE_SIZE));
  const visibleCustomerNameCandidates = customerNameCandidates.slice(
    customerNamePage * CUSTOMER_NAME_PAGE_SIZE,
    (customerNamePage + 1) * CUSTOMER_NAME_PAGE_SIZE,
  );
  useEffect(() => {
    setCustomerNamePage(0);
  }, [query]);
  useEffect(() => {
    if (customerNamePage >= customerNamePageCount) setCustomerNamePage(customerNamePageCount - 1);
  }, [customerNamePage, customerNamePageCount]);
  const hierarchy = useMemo(() => {
    const keyword = normalizeCustomerSearch(query.trim());
    const matches = (values: Array<string | null | undefined>) => !keyword || values
      .some((value) => normalizeCustomerSearch(String(value ?? '')).startsWith(keyword));
    const customerMatches = (customer: Customer) => matches([
      customer.customerCode,
      customer.clinicName,
      customer.clinicNameKana,
      customer.medicalCorporationName,
      ...((addresses[customer.id] ?? []).flatMap((address) => [address.shipToName, address.address, address.recipient])),
    ]);
    const groups = billingAccounts.map((account) => {
      const accountMatches = matches([account.billingCode, account.billingName, account.billingNameKana]);
      const customers = items.filter((customer) => customer.billingAccountId === account.id);
      return {
        account,
        customers: accountMatches ? customers : customers.filter(customerMatches),
        visible: accountMatches || customers.some(customerMatches),
      };
    }).filter((group) => group.visible);
    const unassigned = items
      .filter((customer) => !customer.billingAccountId || !billingAccounts.some((account) => account.id === customer.billingAccountId))
      .filter(customerMatches);
    return { groups, unassigned };
  }, [addresses, billingAccounts, items, query]);

  const renderHierarchyTableBody = (
    account: BillingAccount | null,
    customers: Customer[],
    key: string,
  ) => {
    const accountRowCount = Math.max(1, customers.reduce(
      (total, customer) => total + Math.max(1, (addresses[customer.id] ?? []).length),
      0,
    ));
    if (customers.length === 0) {
      return (
        <tbody className="customer-hierarchy-table-group" key={key}>
          <tr>
            <td className="customer-hierarchy-billing-cell">
              <span className="customer-hierarchy-table-badge is-billing">請求先</span>
              <strong>{account?.billingName ?? '請求先未設定'}</strong>
              {account ? <span>{account.billingCode}　｜　{account.billingCycle === 'monthly' ? `月締め（${account.closingDay ?? '—'}日）` : '都度請求'}</span> : null}
              {account ? <Link className="btn btn-secondary btn-sm" to={`/billing-accounts/${account.id}`}>請求先設定</Link> : null}
            </td>
            <td colSpan={3} className="customer-hierarchy-table-empty">紐づく顧客がありません</td>
          </tr>
        </tbody>
      );
    }
    return (
      <tbody className="customer-hierarchy-table-group" key={key}>
        {customers.flatMap((customer, customerIndex) => {
          const customerAddresses = addresses[customer.id] ?? [];
          const rows = customerAddresses.length ? customerAddresses : [null];
          return rows.map((address, addressIndex) => (
            <tr key={`${customer.id}-${address?.id ?? 'empty'}`}>
              {customerIndex === 0 && addressIndex === 0 ? (
                <td className="customer-hierarchy-billing-cell" rowSpan={accountRowCount}>
                  <span className="customer-hierarchy-table-badge is-billing">請求先</span>
                  <strong>{account?.billingName ?? '請求先未設定'}</strong>
                  {account ? <span>{account.billingCode}　｜　{account.billingCycle === 'monthly' ? `月締め（${account.closingDay ?? '—'}日）` : '都度請求'}</span> : null}
                  {account ? <Link className="btn btn-secondary btn-sm" to={`/billing-accounts/${account.id}`}>請求先設定</Link> : null}
                </td>
              ) : null}
              {addressIndex === 0 ? (
                <td className="customer-hierarchy-customer-cell" rowSpan={rows.length}>
                  <span className="customer-hierarchy-table-badge is-customer">顧客</span>
                  <strong>{customer.clinicName}</strong>
                  <span>{customer.customerCode}</span>
                  <Link className="btn btn-secondary btn-sm" to={`/customers/${customer.id}`}>顧客詳細・医師</Link>
                </td>
              ) : null}
              <td className="customer-hierarchy-shipping-cell">
                {address ? (
                  <><strong>{address.shipToName}</strong>{address.isDefault ? <span className="default-badge">既定</span> : null}</>
                ) : <span className="customer-hierarchy-table-muted">配送先未登録</span>}
              </td>
              <td className="customer-hierarchy-address-cell">
                {address ? <><span>〒{address.postalCode} {address.address}</span>{address.recipient ? <small>受取人：{address.recipient}</small> : null}</> : '—'}
              </td>
            </tr>
          ));
        })}
      </tbody>
    );
  };
  return (
    <main className="page medical-page">
      <div className="medical-hero customer-list-hero">
        <div>
          <p className="eyebrow">CUSTOMER HIERARCHY</p>
          <h1 className="page-title">顧客</h1>
          <p className="page-description">請求先を起点に、顧客と配送先の関係を確認します。医師は顧客詳細で管理します。</p>
        </div>
        <div className="customer-list-toolbar">
          <div className="customer-list-tools">
            <label className="list-filter-field">
              <span>検索</span>
              <input className="profile-search" placeholder="請求先・顧客・配送先を検索" value={query} onChange={(event) => setQuery(event.target.value)} />
            </label>
            <Link className="btn btn-secondary" to="/billing-accounts">請求先を管理</Link>
          </div>
          <Link className="btn btn-primary" to="/customers/new">＋ 顧客を登録</Link>
        </div>
      </div>
      {loading ? <Loading /> : error ? <ErrorView message={error} /> : (
        <section className="customer-hierarchy">
          <div className="customer-name-finder">
            <div className="customer-name-finder-heading">
              <div>
                <strong>顧客名から探す</strong>
                {query ? <button type="button" className="customer-name-clear" onClick={() => setQuery('')}>クリア</button> : null}
                <span>{query.trim() ? `${customerNameCandidates.length}件一致` : `全${items.length}件から検索`}</span>
              </div>
            </div>
            {customerNameCandidates.length > 0 ? (
              <div className="customer-name-pager" aria-label="顧客名候補のページ切り替え">
                <button
                  type="button"
                  disabled={customerNamePage === 0}
                  onClick={() => setCustomerNamePage((page) => Math.max(0, page - 1))}
                >
                  前へ
                </button>
                <span>{customerNamePage + 1} / {customerNamePageCount}</span>
                <button
                  type="button"
                  disabled={customerNamePage + 1 >= customerNamePageCount}
                  onClick={() => setCustomerNamePage((page) => Math.min(customerNamePageCount - 1, page + 1))}
                >
                  次へ
                </button>
              </div>
            ) : null}
            <div className="customer-name-candidates" aria-label="顧客名の候補">
              {visibleCustomerNameCandidates.map((customer) => (
                <button
                  type="button"
                  key={customer.id}
                  title={`${customer.customerCode} ${customer.clinicName}`}
                  onClick={() => setQuery(customer.clinicName)}
                >
                  <span>{customer.clinicName}</span>
                  <small>{customer.customerCode}</small>
                </button>
              ))}
              {customerNameCandidates.length === 0 ? <p>一致する顧客名がありません</p> : null}
            </div>
            {customerNameCandidates.length > CUSTOMER_NAME_PAGE_SIZE ? <p className="customer-name-finder-hint">上の検索欄に顧客名の一部を入力すると候補をさらに絞れます。</p> : null}
          </div>
          {(hierarchy.groups.length || hierarchy.unassigned.length) ? (
            <section className="customer-hierarchy-table-section">
              <h2>請求先・顧客・配送先</h2>
              <div className="customer-hierarchy-table-wrap">
                <table className="customer-hierarchy-table">
                  <colgroup><col className="billing-column" /><col className="customer-column" /><col className="shipping-column" /><col className="address-column" /></colgroup>
                  <thead><tr><th>請求先</th><th>顧客</th><th>配送先</th><th>住所</th></tr></thead>
                  {hierarchy.groups.map(({ account, customers }) => renderHierarchyTableBody(account, customers, account.id))}
                  {hierarchy.unassigned.length ? renderHierarchyTableBody(null, hierarchy.unassigned, 'unassigned') : null}
                </table>
              </div>
            </section>
          ) : null}
          {!hierarchy.groups.length && !hierarchy.unassigned.length ? <div className="profile-state">条件に一致する顧客がありません</div> : null}
        </section>
      )}
    </main>
  );
}

export function CustomerCreatePage() {
  const navigate = useNavigate();
  const [form, setForm] = useState({
    customerCode: '', clinicName: '', clinicNameKana: '', postalCode: '', address: '',
    tel: '', fax: '', email: '', billingCycle: 'per_order' as 'per_order' | 'monthly',
    closingDay: '', paymentTerms: '', licenseInfo: '', note: '',
    effectiveFrom: todayInputValue(), effectiveTo: '',
    medicalCorporationId: '', billingAccountId: '',
  });
  const [address, setAddress] = useState({ ...emptyAddress, isDefault: true });
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [billingOptions, setBillingOptions] = useState<Array<{ id: string; label: string }>>([]);
  const [corporationOptions, setCorporationOptions] = useState<Array<{ id: string; label: string }>>([]);
  useEffect(() => {
    void getBillingAccounts().then((result) => setBillingOptions(result.items.map((item) => ({ id: item.id, label: `${item.billingCode}：${item.billingName}` })))).catch(() => undefined);
    void getMedicalCorporations().then((result) => setCorporationOptions(result.items.map((item) => ({ id: item.id, label: `${item.corporationCode}：${item.corporationName}` })))).catch(() => undefined);
  }, []);

  const patch = (key: keyof typeof form, value: string) => setForm((current) => ({ ...current, [key]: value }));
  const patchAddress = (key: keyof typeof address, value: string | boolean) =>
    setAddress((current) => ({ ...current, [key]: value }));
  const copyFromClinic = () => setAddress((current) => ({
    ...current,
    shipToName: current.shipToName || form.clinicName,
    postalCode: current.postalCode || form.postalCode,
    address: current.address || form.address,
    tel: current.tel || form.tel,
    isDefault: true,
  }));

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (saving) return;
    const errors: Record<string, string> = {};
    if (!form.customerCode.trim()) errors.customerCode = '顧客コードを入力してください';
    if (!form.clinicName.trim()) errors.clinicName = 'クリニック名を入力してください';
    if (!form.postalCode.trim()) errors.postalCode = '郵便番号を入力してください';
    if (!form.address.trim()) errors.address = 'クリニック住所を入力してください';
    if (!form.effectiveFrom) errors.effectiveFrom = '適用開始日を入力してください';
    if (form.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)) errors.email = 'メール形式が不正です';
    if (form.billingCycle === 'monthly' && !form.closingDay) errors.closingDay = '月締めの場合は締め日が必要です';
    if (!form.medicalCorporationId) errors.medicalCorporationId = '医療法人を選択してください';
    if (!form.billingAccountId) errors.billingAccountId = '請求先を選択してください';
    if (!address.shipToName.trim()) errors.shipToName = '配送先名を入力してください';
    if (!address.postalCode.trim()) errors.addressPostalCode = '郵便番号を入力してください';
    if (!address.address.trim()) errors.addressAddress = '住所を入力してください';
    if (!address.tel.trim()) errors.addressTel = '電話番号を入力してください';
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      setError('入力内容を確認してください');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const created = await createCustomer({
        customerCode: form.customerCode.trim(),
        clinicName: form.clinicName.trim(),
        clinicNameKana: form.clinicNameKana.trim() || null,
        postalCode: form.postalCode.trim(),
        address: form.address.trim(),
        tel: form.tel.trim() || null,
        fax: form.fax.trim() || null,
        email: form.email.trim() || null,
        billingCycle: form.billingCycle,
        closingDay: form.closingDay ? Number(form.closingDay) : null,
        paymentTerms: form.paymentTerms.trim() || null,
        licenseInfo: form.licenseInfo.trim() || null,
        note: form.note.trim() || null,
        effectiveFrom: form.effectiveFrom,
        effectiveTo: form.effectiveTo || null,
        medicalCorporationId: form.medicalCorporationId || null,
        billingAccountId: form.billingAccountId || null,
        billingAccountValidFrom: form.effectiveFrom,
        defaultAddress: {
          shipToName: address.shipToName.trim(),
          postalCode: address.postalCode.trim(),
          address: address.address.trim(),
          recipient: address.recipient.trim() || null,
          tel: address.tel.trim(),
          deliveryNote: address.deliveryNote.trim() || null,
          isDefault: true,
        },
      });
      navigate(`/customers/${created.id}?created=1`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : '顧客を登録できません');
    } finally {
      setSaving(false);
    }
  };

  const errorText = (key: string) => (fieldErrors[key] ? <span className="field-error">{fieldErrors[key]}</span> : null);


  return (
    <main className="page medical-page">
      <nav className="profile-breadcrumb"><Link to="/customers">顧客・医師一覧</Link><span>/</span><span>顧客登録</span></nav>
      <h1 className="page-title">顧客を登録</h1>
      <p className="page-description">顧客情報と最初の配送先を同じ画面で登録します。医師は登録後の顧客明細から1名登録できます。</p>
      {error ? <ErrorView message={error} /> : null}
      <form onSubmit={submit}>
        <section className="card card-pad">
          <h2 className="section-title">顧客情報</h2>
          <div className="form-grid">
            <div className="field">
              <label className="required">顧客コード</label>
              <input value={form.customerCode} onChange={(event) => patch('customerCode', event.target.value)} />
              {errorText('customerCode')}
            </div>
            <div className="field">
              <label className="required">クリニック名</label>
              <input value={form.clinicName} onChange={(event) => patch('clinicName', event.target.value)} />
              {errorText('clinicName')}
            </div>
            <div className="field">
              <label>クリニック名（カナ）</label>
              <input value={form.clinicNameKana} onChange={(event) => patch('clinicNameKana', event.target.value)} />
            </div>
            <div className="field">
              <label className="required">郵便番号</label>
              <input value={form.postalCode} onChange={(event) => patch('postalCode', event.target.value)} />
              {errorText('postalCode')}
            </div>
            <div className="field span-2">
              <label className="required">クリニック住所</label>
              <input value={form.address} onChange={(event) => patch('address', event.target.value)} />
              {errorText('address')}
            </div>
            <div className="field">
              <label>電話番号</label>
              <input value={form.tel} onChange={(event) => patch('tel', event.target.value)} />
            </div>
            <div className="field">
              <label>FAX</label>
              <input value={form.fax} onChange={(event) => patch('fax', event.target.value)} />
            </div>
            <div className="field">
              <label>メール</label>
              <input type="email" value={form.email} onChange={(event) => patch('email', event.target.value)} />
              {errorText('email')}
            </div>
            <div className="field">
              <label className="required">医療法人</label>
              <select value={form.medicalCorporationId} onChange={(event) => patch('medicalCorporationId', event.target.value)}>
                <option value="">選択してください</option>
                {corporationOptions.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
              </select>
              {errorText('medicalCorporationId')}
            </div>
            <div className="field">
              <label className="required">請求先</label>
              <select value={form.billingAccountId} onChange={(event) => patch('billingAccountId', event.target.value)}>
                <option value="">選択してください</option>
                {billingOptions.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
              </select>
              {errorText('billingAccountId')}
            </div>
            <div className="field">
              <label className="required">請求サイクル</label>
              <select value={form.billingCycle} onChange={(event) => patch('billingCycle', event.target.value)}>
                <option value="per_order">都度請求</option>
                <option value="monthly">月締め</option>
              </select>
            </div>
            <div className="field">
              <label>締め日</label>
              <input type="number" min={1} max={31} value={form.closingDay} onChange={(event) => patch('closingDay', event.target.value)} />
              {errorText('closingDay')}
            </div>
            <div className="field">
              <label>支払条件</label>
              <input value={form.paymentTerms} onChange={(event) => patch('paymentTerms', event.target.value)} />
            </div>
            <div className="field">
              <label className="required">適用開始日</label>
              <input type="date" value={form.effectiveFrom} onChange={(event) => patch('effectiveFrom', event.target.value)} />
              {errorText('effectiveFrom')}
            </div>
            <div className="field">
              <label>適用終了日（空欄は期限なし）</label>
              <input type="date" value={form.effectiveTo} onChange={(event) => patch('effectiveTo', event.target.value)} />
            </div>
            <div className="field span-2">
              <label>許可・免許情報</label>
              <input value={form.licenseInfo} onChange={(event) => patch('licenseInfo', event.target.value)} />
            </div>
            <div className="field span-2">
              <label>備考</label>
              <input value={form.note} onChange={(event) => patch('note', event.target.value)} />
            </div>
          </div>
        </section>


        <section className="card card-pad">
          <div className="inline" style={{ justifyContent: 'space-between' }}>
            <h2 className="section-title" style={{ marginBottom: 0 }}>最初の配送先</h2>
            <button type="button" className="btn btn-secondary btn-sm" onClick={copyFromClinic}>顧客情報をコピー</button>
          </div>
          <p className="field-hint">初回登録の配送先は既定の配送先として登録されます。</p>
          <div className="form-grid">
            <div className="field">
              <label className="required">配送先名</label>
              <input value={address.shipToName} onChange={(event) => patchAddress('shipToName', event.target.value)} />
              {errorText('shipToName')}
            </div>
            <div className="field">
              <label className="required">郵便番号</label>
              <input value={address.postalCode} onChange={(event) => patchAddress('postalCode', event.target.value)} />
              {errorText('addressPostalCode')}
            </div>
            <div className="field span-2">
              <label className="required">住所</label>
              <input value={address.address} onChange={(event) => patchAddress('address', event.target.value)} />
              {errorText('addressAddress')}
            </div>
            <div className="field">
              <label>受取人</label>
              <input value={address.recipient} onChange={(event) => patchAddress('recipient', event.target.value)} />
            </div>
            <div className="field">
              <label className="required">電話番号</label>
              <input value={address.tel} onChange={(event) => patchAddress('tel', event.target.value)} />
              {errorText('addressTel')}
            </div>
            <div className="field span-2">
              <label>配送時の注意</label>
              <input value={address.deliveryNote} onChange={(event) => patchAddress('deliveryNote', event.target.value)} />
            </div>
          </div>
        </section>

        <div className="inline" style={{ justifyContent: 'flex-end', marginTop: 16 }}>
          <Link className="btn btn-secondary" to="/customers">キャンセル</Link>
          <button className="btn btn-primary" disabled={saving}>{saving ? '登録中…' : '顧客を登録'}</button>
        </div>
      </form>
    </main>
  );
}


export interface HistoryTarget {
  kind: 'customer' | 'doctor';
  id: string;
  title: string;
  defaultCustomer?: { clinicName: string; postalCode: string; address: string; tel: string | null };
  defaultDoctor?: { displayName: string; address: string | null; tel: string | null };
}

export function InformationHistoryDialog({
  open, target, onClose, onChanged,
}: {
  open: boolean;
  target: HistoryTarget | null;
  onClose: () => void;
  onChanged: () => Promise<void> | void;
}) {
  type HistoryItem = CustomerInformationHistory | DoctorInformationHistory;
  const [items, setItems] = useState<HistoryItem[]>([]);
  const [includeInactive, setIncludeInactive] = useState(false);
  const [editing, setEditing] = useState<HistoryItem | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({
    validFrom: todayInputValue(), validTo: '', clinicName: '', postalCode: '', address: '', tel: '', displayName: '',
  });

  const load = async () => {
    if (!target) return;
    try {
      if (target.kind === 'customer') {
        const result = await getCustomerInformationHistories(target.id, includeInactive);
        setItems(result.items);
      } else {
        const result = await getDoctorInformationHistories(target.id, includeInactive);
        setItems(result.items);
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : '履歴を取得できません');
    }
  };

  useEffect(() => {
    if (open && target) {
      setEditing(null);
      setShowForm(false);
      setError('');
      void load();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, target, includeInactive]);

  if (!open || !target) return null;

  const resetForm = () => {
    setForm({
      validFrom: todayInputValue(),
      validTo: '',
      clinicName: target.defaultCustomer?.clinicName ?? '',
      postalCode: target.defaultCustomer?.postalCode ?? '',
      address: target.defaultCustomer?.address ?? target.defaultDoctor?.address ?? '',
      tel: target.defaultCustomer?.tel ?? target.defaultDoctor?.tel ?? '',
      displayName: target.defaultDoctor?.displayName ?? '',
    });
  };

  const startAdd = () => {
    resetForm();
    setEditing(null);
    setShowForm(true);
    setError('');
  };

  const startEdit = (item: HistoryItem) => {
    setEditing(item);
    setForm({
      validFrom: item.validFrom,
      validTo: item.validTo ?? '',
      clinicName: 'clinicName' in item ? item.clinicName : '',
      postalCode: 'postalCode' in item ? item.postalCode : '',
      address: item.address ?? '',
      tel: item.tel ?? '',
      displayName: 'displayName' in item ? item.displayName : '',
    });
    setShowForm(true);
    setError('');
  };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    const payload = target.kind === 'customer'
      ? {
          clinicName: form.clinicName, postalCode: form.postalCode, address: form.address,
          tel: form.tel || null, validFrom: form.validFrom, validTo: form.validTo || null,
          expectedUpdatedAt: editing?.updatedAt,
        }
      : {
          displayName: form.displayName, address: form.address || null, tel: form.tel || null,
          validFrom: form.validFrom, validTo: form.validTo || null,
          expectedUpdatedAt: editing?.updatedAt,
        };
    try {
      if (target.kind === 'customer') {
        if (editing) await updateCustomerInformationHistory(target.id, editing.id, payload);
        else await createCustomerInformationHistory(target.id, payload);
      } else {
        if (editing) await updateDoctorInformationHistory(target.id, editing.id, payload);
        else await createDoctorInformationHistory(target.id, payload);
      }
      setShowForm(false);
      setEditing(null);
      await load();
      await onChanged();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : '履歴を保存できません');
    } finally {
      setBusy(false);
    }
  };

  const remove = async (item: HistoryItem) => {
    const period = `${item.validFrom} 〜 ${item.validTo ?? '期限なし'}`;
    if (!window.confirm(`次の履歴を削除しますか？\n適用期間：${period}\nこの操作は監査ログに記録されます。`)) return;
    setBusy(true);
    setError('');
    try {
      if (target.kind === 'customer') await deleteCustomerInformationHistory(target.id, item.id);
      else await deleteDoctorInformationHistory(target.id, item.id);
      await load();
      await onChanged();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : '履歴を削除できません');
    } finally {
      setBusy(false);
    }
  };

  const today = todayInputValue();
  const statusOf = (item: HistoryItem) => {
    if (item.validFrom <= today && (!item.validTo || item.validTo >= today)) return '適用中';
    if (item.validFrom > today) return '予約';
    return '終了';
  };
  const contentOf = (item: HistoryItem) => (
    <div>
      <strong>{'clinicName' in item ? item.clinicName : item.displayName}</strong>
      <div className="subtle">
        {'postalCode' in item ? `〒${item.postalCode} ` : ''}{item.address ?? '—'}
        {item.tel ? ` / ${item.tel}` : ''}
      </div>
    </div>
  );


  return (
    <div className="app-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div className="app-modal app-modal-wide" role="dialog" aria-modal="true" aria-labelledby="history-dialog-title">
        <div className="app-modal-header">
          <h2 id="history-dialog-title">{target.title}の入力履歴</h2>
          <button type="button" className="app-modal-close" onClick={onClose} aria-label="閉じる">×</button>
        </div>
        <div className="history-dialog-body">
          <div className="inline" style={{ justifyContent: 'space-between', marginBottom: 12 }}>
            <label className="inline" style={{ gap: 6 }}>
              <input type="checkbox" checked={includeInactive} onChange={(event) => setIncludeInactive(event.target.checked)} />
              削除済みを表示
            </label>
            <button type="button" className="btn btn-secondary btn-sm" onClick={startAdd}>＋ 新しい履歴を追加</button>
          </div>
          {error ? <ErrorView message={error} /> : null}
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr><th>適用開始日</th><th>適用終了日</th><th>対象情報</th><th>状態</th><th>登録日時</th><th>操作</th></tr>
              </thead>
              <tbody>
                {items.length === 0 ? (
                  <tr><td colSpan={6}>履歴がありません</td></tr>
                ) : items.map((item) => (
                  <tr key={item.id} className={item.isActive ? '' : 'history-inactive'}>
                    <td>{item.validFrom}</td>
                    <td>{item.validTo ?? '期限なし'}</td>
                    <td>{contentOf(item)}</td>
                    <td>{item.isActive ? statusOf(item) : '削除済み'}</td>
                    <td>{item.createdAt?.slice(0, 19).replace('T', ' ')}</td>
                    <td>
                      {item.isActive ? (
                        <div className="inline" style={{ gap: 6 }}>
                          <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={() => startEdit(item)}>編集</button>
                          <button type="button" className="btn btn-danger btn-sm" disabled={busy} onClick={() => void remove(item)}>削除</button>
                        </div>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {showForm ? (
            <form className="history-form card card-pad" onSubmit={save}>
              <h3>{editing ? '履歴を編集' : '新しい履歴を追加'}</h3>
              <div className="form-grid">
                <div className="field">
                  <label className="required">適用開始日</label>
                  <input type="date" required value={form.validFrom} onChange={(event) => setForm({ ...form, validFrom: event.target.value })} />
                </div>
                <div className="field">
                  <label>適用終了日（空欄は期限なし）</label>
                  <input type="date" value={form.validTo} onChange={(event) => setForm({ ...form, validTo: event.target.value })} />
                </div>
                {target.kind === 'customer' ? (
                  <>
                    <div className="field">
                      <label className="required">クリニック名</label>
                      <input required value={form.clinicName} onChange={(event) => setForm({ ...form, clinicName: event.target.value })} />
                    </div>
                    <div className="field">
                      <label className="required">郵便番号</label>
                      <input required value={form.postalCode} onChange={(event) => setForm({ ...form, postalCode: event.target.value })} />
                    </div>
                    <div className="field span-2">
                      <label className="required">クリニック住所</label>
                      <input required value={form.address} onChange={(event) => setForm({ ...form, address: event.target.value })} />
                    </div>
                    <div className="field">
                      <label>電話番号</label>
                      <input value={form.tel} onChange={(event) => setForm({ ...form, tel: event.target.value })} />
                    </div>
                  </>
                ) : (
                  <>
                    <div className="field">
                      <label className="required">医師名</label>
                      <input required value={form.displayName} onChange={(event) => setForm({ ...form, displayName: event.target.value })} />
                    </div>
                    <div className="field span-2">
                      <label>医師住所</label>
                      <input value={form.address} onChange={(event) => setForm({ ...form, address: event.target.value })} />
                    </div>
                    <div className="field">
                      <label>電話番号</label>
                      <input value={form.tel} onChange={(event) => setForm({ ...form, tel: event.target.value })} />
                    </div>
                  </>
                )}
              </div>
              <div className="inline" style={{ justifyContent: 'flex-end' }}>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => { setShowForm(false); setEditing(null); }}>キャンセル</button>
                <button className="btn btn-primary btn-sm" disabled={busy}>{busy ? '保存中…' : '保存'}</button>
              </div>
            </form>
          ) : null}
        </div>
        <div className="app-modal-actions">
          <button type="button" className="btn btn-secondary" onClick={onClose}>閉じる</button>
        </div>
      </div>
    </div>
  );
}


export function CustomerProfilePage() {
  const { customerId } = useParams();
  const [searchParams] = useSearchParams();
  const [data, setData] = useState<CustomerProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState<string | null>(searchParams.get('created') === '1' ? '顧客を登録しました' : null);
  const [aliasSaving, setAliasSaving] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState(false);
  const [editingBillingSettings, setEditingBillingSettings] = useState(false);
  const [billingSettingsForm, setBillingSettingsForm] = useState({
    billingCycle: 'per_order' as 'per_order' | 'monthly',
    closingDay: '',
    paymentTerms: '',
  });
  const [customerForm, setCustomerForm] = useState({
    customerCode: '', clinicName: '', clinicNameKana: '', postalCode: '', address: '',
    tel: '', fax: '', email: '', billingCycle: 'per_order' as 'per_order' | 'monthly',
    closingDay: '', paymentTerms: '', licenseInfo: '', note: '',
    effectiveFrom: todayInputValue(), effectiveTo: '',
    medicalCorporationId: '', billingAccountId: '',
  });
  const [billingOptions, setBillingOptions] = useState<Array<{ id: string; label: string }>>([]);
  const [corporationOptions, setCorporationOptions] = useState<Array<{ id: string; label: string }>>([]);
  const [customerErrors, setCustomerErrors] = useState<Record<string, string>>({});
  const [addressModal, setAddressModal] = useState<{ mode: 'add' | 'edit'; address: CustomerAddress | null } | null>(null);
  const [addressForm, setAddressForm] = useState({ ...emptyAddress });
  const [addressError, setAddressError] = useState('');
  const [historyTarget, setHistoryTarget] = useState<HistoryTarget | null>(null);
  const [showDoctor, setShowDoctor] = useState(false);
  const [doctorEdit, setDoctorEdit] = useState<Doctor | null>(null);
  const [doctorForm, setDoctorForm] = useState({ ...emptyDoctor });
  const [doctorEffectiveFrom, setDoctorEffectiveFrom] = useState(todayInputValue());
  const [license, setLicense] = useState<File | null>(null);
  const [alias, setAlias] = useState('');
  const [aliasKind, setAliasKind] = useState<CustomerAliasKind>('variant');
  const actor = useAuthStore((state) => state.actor);
  const canEdit = actor?.role !== 'sales';
  const aliasKindOptionsQuery = useOptions('customer_alias_kind');
  const aliasKindOptions = useMemo(() => {
    const configured = new Map(
      (aliasKindOptionsQuery.data ?? [])
        .filter((option) => option.code)
        .map((option) => [option.code as CustomerAliasKind, option.value]),
    );
    return (Object.keys(CUSTOMER_ALIAS_KIND_FALLBACKS) as CustomerAliasKind[]).map((code) => ({
      code,
      label: configured.get(code) ?? CUSTOMER_ALIAS_KIND_FALLBACKS[code],
    }));
  }, [aliasKindOptionsQuery.data]);
  const aliasKindUsage = useMemo(
    () => Object.fromEntries(aliasKindOptions.map((option) => [option.code, option.label])) as Record<CustomerAliasKind, string>,
    [aliasKindOptions],
  );

  const reload = () => customerId ? getCustomerProfile(customerId).then(setData) : Promise.resolve();
  useEffect(() => {
    reload().catch((caught) => setError(caught.message)).finally(() => setLoading(false));
    void getBillingAccounts().then((result) => setBillingOptions(result.items.map((item) => ({ id: item.id, label: `${item.billingCode}：${item.billingName}` })))).catch(() => undefined);
    void getMedicalCorporations().then((result) => setCorporationOptions(result.items.map((item) => ({ id: item.id, label: `${item.corporationCode}：${item.corporationName}` })))).catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [customerId]);

  const startCustomerEdit = () => {
    if (!data) return;
    const info = data.currentInformation ?? data.customer;
    setCustomerForm({
      customerCode: data.customer.customerCode,
      clinicName: info.clinicName,
      clinicNameKana: data.customer.clinicNameKana ?? '',
      postalCode: info.postalCode,
      address: info.address,
      tel: info.tel ?? '',
      fax: data.customer.fax ?? '',
      email: data.customer.email ?? '',
      billingCycle: data.customer.billingCycle,
      closingDay: data.customer.closingDay !== null ? String(data.customer.closingDay) : '',
      paymentTerms: data.customer.paymentTerms ?? '',
      licenseInfo: data.customer.licenseInfo ?? '',
      note: data.customer.note ?? '',
      effectiveFrom: todayInputValue(),
      effectiveTo: '',
      medicalCorporationId: data.customer.medicalCorporationId ?? '',
      billingAccountId: data.customer.billingAccountId ?? '',
    });
    setCustomerErrors({});
    setEditingCustomer(true);
  };

  const startBillingSettingsEdit = () => {
    if (!data) return;
    setBillingSettingsForm({
      billingCycle: data.customer.billingCycle,
      closingDay: data.customer.closingDay !== null ? String(data.customer.closingDay) : '',
      paymentTerms: data.customer.paymentTerms ?? '',
    });
    setEditingBillingSettings(true);
    setError('');
  };

  const saveBillingSettings = async () => {
    if (!customerId) return;
    if (billingSettingsForm.billingCycle === 'monthly' && !billingSettingsForm.closingDay) {
      setError('月締め顧客は締め日を入力してください');
      return;
    }
    try {
      setError('');
      await updateCustomer(customerId, {
        billingCycle: billingSettingsForm.billingCycle,
        closingDay:
          billingSettingsForm.billingCycle === 'monthly'
            ? Number(billingSettingsForm.closingDay)
            : null,
        paymentTerms: billingSettingsForm.paymentTerms.trim() || null,
      });
      setEditingBillingSettings(false);
      await reload();
      setSuccess('請求・締め設定を更新しました');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : '請求・締め設定を更新できません');
    }
  };

  const saveCustomer = async (event: FormEvent) => {
    event.preventDefault();
    if (!customerId || !data) return;
    const info = data.currentInformation ?? data.customer;
    const historyChanged =
      customerForm.clinicName.trim() !== info.clinicName ||
      customerForm.postalCode.trim() !== info.postalCode ||
      customerForm.address.trim() !== info.address ||
      (customerForm.tel.trim() || null) !== (info.tel ?? null);
    if (historyChanged && !customerForm.effectiveFrom) {
      setCustomerErrors({ effectiveFrom: 'クリニック名・住所・電話番号を変更する場合は適用開始日が必要です' });
      return;
    }
    setCustomerErrors({});
    try {
      await updateCustomer(customerId, {
        customerCode: customerForm.customerCode.trim(),
        clinicName: customerForm.clinicName.trim(),
        clinicNameKana: customerForm.clinicNameKana.trim() || null,
        postalCode: customerForm.postalCode.trim(),
        address: customerForm.address.trim(),
        tel: customerForm.tel.trim() || null,
        fax: customerForm.fax.trim() || null,
        email: customerForm.email.trim() || null,
        billingCycle: customerForm.billingCycle,
        closingDay: customerForm.closingDay ? Number(customerForm.closingDay) : null,
        paymentTerms: customerForm.paymentTerms.trim() || null,
        licenseInfo: customerForm.licenseInfo.trim() || null,
        note: customerForm.note.trim() || null,
        effectiveFrom: historyChanged ? customerForm.effectiveFrom : undefined,
        effectiveTo: historyChanged ? (customerForm.effectiveTo || null) : undefined,
        medicalCorporationId: customerForm.medicalCorporationId || null,
      });
      if (data && customerForm.billingAccountId && customerForm.billingAccountId !== data.customer.billingAccountId) {
        await updateCustomerBillingAssignment(customerId, {
          billingAccountId: customerForm.billingAccountId,
          validFrom: todayInputValue(),
        });
      }
      setEditingCustomer(false);
      await reload();
      setSuccess('顧客情報を更新しました');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : '顧客情報を更新できません');
    }
  };


  const openAddressModal = (mode: 'add' | 'edit', address: CustomerAddress | null) => {
    setAddressError('');
    if (mode === 'edit' && address) {
      setAddressForm({
        shipToName: address.shipToName, postalCode: address.postalCode, address: address.address,
        recipient: address.recipient ?? '', tel: address.tel, deliveryNote: address.deliveryNote ?? '',
        isDefault: address.isDefault,
      });
    } else {
      const info = data?.currentInformation ?? data?.customer;
      setAddressForm({
        ...emptyAddress,
        shipToName: info?.clinicName ?? '',
        postalCode: info?.postalCode ?? '',
        address: info?.address ?? '',
        tel: info?.tel ?? '',
        isDefault: (data?.addresses.length ?? 0) === 0,
      });
    }
    setAddressModal({ mode, address });
  };

  const saveAddress = async (event: FormEvent) => {
    event.preventDefault();
    if (!customerId || !addressModal) return;
    if (!addressForm.shipToName.trim() || !addressForm.postalCode.trim() || !addressForm.address.trim() || !addressForm.tel.trim()) {
      setAddressError('配送先名・郵便番号・住所・電話番号は必須です');
      return;
    }
    setAddressError('');
    const payload = {
      shipToName: addressForm.shipToName.trim(),
      postalCode: addressForm.postalCode.trim(),
      address: addressForm.address.trim(),
      recipient: addressForm.recipient.trim() || null,
      tel: addressForm.tel.trim(),
      deliveryNote: addressForm.deliveryNote.trim() || null,
      isDefault: addressForm.isDefault,
    };
    try {
      if (addressModal.mode === 'edit' && addressModal.address) {
        await updateCustomerAddress(customerId, addressModal.address.id, payload);
      } else {
        await createCustomerAddress(customerId, payload);
      }
      setAddressModal(null);
      await reload();
      setSuccess(addressModal.mode === 'edit' ? '配送先を更新しました' : '配送先を追加しました');
    } catch (caught) {
      setAddressError(caught instanceof Error ? caught.message : '配送先を保存できません');
    }
  };

  const deactivateAddress = async (address: CustomerAddress) => {
    if (!customerId) return;
    if (!window.confirm(`配送先「${address.shipToName}」を無効化しますか？`)) return;
    try {
      await deleteCustomerAddress(customerId, address.id);
      await reload();
      setSuccess('配送先を無効化しました');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : '配送先を無効化できません');
    }
  };

  const openDoctorModal = (doctor: Doctor | null) => {
    setDoctorEdit(doctor);
    setLicense(null);
    setDoctorEffectiveFrom(todayInputValue());
    if (doctor) {
      setDoctorForm({
        displayName: doctor.displayName, displayNameKana: doctor.displayNameKana ?? '',
        department: doctor.department ?? '', email: doctor.email ?? '', tel: doctor.tel ?? '',
        birthDate: doctor.birthDate, gender: doctor.gender, address: doctor.address ?? '',
        profile: doctor.profile ?? '', affiliations: doctor.affiliations ?? '',
        qualifications: doctor.qualifications ?? '', specialty: doctor.specialty ?? '',
        treatmentStyle: doctor.treatmentStyle ?? '', message: doctor.message ?? '',
        employeeIdentifier: doctor.employeeIdentifier ?? '', employeeNumber: doctor.employeeNumber ?? '',
        medicalLicenseNo: doctor.medicalLicenseNo ?? '',
        status: doctor.status,
      });
    } else {
      setDoctorForm({ ...emptyDoctor });
    }
    setShowDoctor(true);
  };

  const saveDoctor = async (event: FormEvent) => {
    event.preventDefault();
    if (!customerId) return;
    try {
      setError('');
      const payload = { ...doctorForm, effectiveFrom: doctorEffectiveFrom };
      if (doctorEdit) {
        await updateDoctor(doctorEdit.id, payload);
      } else {
        const created = await createDoctor(customerId, payload);
        if (license) await addDoctorImage(created.id, { ...(await imagePayload(license, '医師免許証')), imageType: 'credential' });
      }
      setShowDoctor(false);
      await reload();
      setSuccess(doctorEdit ? '医師情報を更新しました' : '医師を登録しました');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : '医師を保存できません');
    }
  };

  const openCustomerHistory = () => {
    if (!data) return;
    const info = data.currentInformation ?? data.customer;
    setHistoryTarget({
      kind: 'customer', id: data.customer.id, title: data.customer.clinicName,
      defaultCustomer: { clinicName: info.clinicName, postalCode: info.postalCode, address: info.address, tel: info.tel },
    });
  };

  const openDoctorHistory = (doctor: Doctor) => {
    setHistoryTarget({
      kind: 'doctor', id: doctor.id, title: doctor.displayName,
      defaultDoctor: { displayName: doctor.displayName, address: doctor.address, tel: doctor.tel },
    });
  };

  const submitAlias = async (event: FormEvent) => {
    event.preventDefault();
    if (!customerId || !alias.trim() || aliasSaving) return;
    setAliasSaving(true);
    setError('');
    try {
      await createCustomerAlias(customerId, alias.trim(), aliasKind);
      setAlias('');
      await reload();
      setSuccess('名称を追加しました');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : '顧客名称を追加できません');
    } finally {
      setAliasSaving(false);
    }
  };


  if (loading) return <main className="page medical-page"><Loading /></main>;
  if (error && !data) return <main className="page medical-page"><ErrorView message={error} /></main>;
  if (!data) return null;
  const { customer, doctors, addresses, aliases } = data;
  const info = data.currentInformation ?? customer;
  const doctor = data.representativeDoctor ?? null;

  return (
    <main className="page medical-page compact-medical">
      {success ? <SuccessAlert message={success} onDismiss={() => setSuccess(null)} /> : null}
      {error ? <ErrorView message={error} /> : null}
      <nav className="profile-breadcrumb">
        <Link to="/customers">顧客・医師一覧</Link><span>/</span><span>{customer.clinicName}</span>
      </nav>
      <div className="compact-profile-title">
        <div>
          <span className="profile-code">{customer.customerCode}</span>
          <h1>{info.clinicName}</h1>
          <p>{customer.clinicNameKana}</p>
        </div>
      </div>
      <>
          <section className="card compact-detail-card">
            <div className="card-header">
              <div><h2 className="card-title">顧客基本情報</h2></div>
              {canEdit ? (
                <div className="inline" style={{ gap: 8 }}>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={openCustomerHistory}>入力履歴</button>
                  {editingCustomer ? (
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => setEditingCustomer(false)}>キャンセル</button>
                  ) : (
                    <button type="button" className="btn btn-primary btn-sm" onClick={startCustomerEdit}>編集</button>
                  )}
                </div>
              ) : null}
            </div>

            {editingCustomer ? (
              <form onSubmit={saveCustomer}>
                <div className="form-grid">
                  <div className="field"><label className="required">顧客コード</label><input value={customerForm.customerCode} onChange={(event) => setCustomerForm({ ...customerForm, customerCode: event.target.value })} /></div>
                  <div className="field"><label className="required">クリニック名</label><input value={customerForm.clinicName} onChange={(event) => setCustomerForm({ ...customerForm, clinicName: event.target.value })} /></div>
                  <div className="field"><label>クリニック名（カナ）</label><input value={customerForm.clinicNameKana} onChange={(event) => setCustomerForm({ ...customerForm, clinicNameKana: event.target.value })} /></div>
                  <div className="field"><label className="required">郵便番号</label><input value={customerForm.postalCode} onChange={(event) => setCustomerForm({ ...customerForm, postalCode: event.target.value })} /></div>
                  <div className="field span-2"><label className="required">クリニック住所</label><input value={customerForm.address} onChange={(event) => setCustomerForm({ ...customerForm, address: event.target.value })} /></div>
                  <div className="field"><label>電話番号</label><input value={customerForm.tel} onChange={(event) => setCustomerForm({ ...customerForm, tel: event.target.value })} /></div>
                  <div className="field"><label>FAX</label><input value={customerForm.fax} onChange={(event) => setCustomerForm({ ...customerForm, fax: event.target.value })} /></div>
                  <div className="field"><label>メール</label><input value={customerForm.email} onChange={(event) => setCustomerForm({ ...customerForm, email: event.target.value })} /></div>
                  <div className="field"><label>医療法人</label><select value={customerForm.medicalCorporationId} onChange={(event) => setCustomerForm({ ...customerForm, medicalCorporationId: event.target.value })}><option value="">選択してください</option>{corporationOptions.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}</select></div>
                  <div className="field"><label>請求先</label><select value={customerForm.billingAccountId} onChange={(event) => setCustomerForm({ ...customerForm, billingAccountId: event.target.value })}><option value="">選択してください</option>{billingOptions.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}</select></div>
                  <div className="field"><label>請求サイクル</label><select value={customerForm.billingCycle} onChange={(event) => setCustomerForm({ ...customerForm, billingCycle: event.target.value as 'per_order' | 'monthly' })}><option value="per_order">都度請求</option><option value="monthly">月締め</option></select></div>
                  <div className="field"><label>締め日</label><input type="number" min={1} max={31} value={customerForm.closingDay} onChange={(event) => setCustomerForm({ ...customerForm, closingDay: event.target.value })} /></div>
                  <div className="field"><label>支払条件</label><input value={customerForm.paymentTerms} onChange={(event) => setCustomerForm({ ...customerForm, paymentTerms: event.target.value })} /></div>
                  <div className="field"><label className="required">適用開始日</label><input type="date" value={customerForm.effectiveFrom} onChange={(event) => setCustomerForm({ ...customerForm, effectiveFrom: event.target.value })} />{customerErrors.effectiveFrom ? <span className="field-error">{customerErrors.effectiveFrom}</span> : null}</div>
                  <div className="field"><label>適用終了日（空欄は期限なし）</label><input type="date" value={customerForm.effectiveTo} onChange={(event) => setCustomerForm({ ...customerForm, effectiveTo: event.target.value })} /></div>
                  <div className="field span-2"><label>許可・免許情報</label><input value={customerForm.licenseInfo} onChange={(event) => setCustomerForm({ ...customerForm, licenseInfo: event.target.value })} /></div>
                  <div className="field span-2"><label>備考</label><input value={customerForm.note} onChange={(event) => setCustomerForm({ ...customerForm, note: event.target.value })} /></div>
                </div>
                <div className="inline" style={{ justifyContent: 'flex-end' }}><button className="btn btn-primary btn-sm">保存</button></div>
              </form>
            ) : (

              <div className="table-wrap">
                <table className="detail-edit-table"><tbody>
                  <tr><th>顧客コード</th><td>{customer.customerCode}</td><th>クリニック名</th><td>{info.clinicName}</td></tr>
                  <tr><th>医療法人</th><td>{data.medicalCorporation?.corporationName ?? customer.medicalCorporationName ?? '—'}</td><th>請求先</th><td>{data.billingAccount?.billingName ?? customer.billingAccountName ?? '—'}</td></tr>
                  <tr><th>カナ</th><td>{customer.clinicNameKana ?? '—'}</td><th>メール</th><td>{customer.email ?? '—'}</td></tr>
                  <tr><th>所在地</th><td>〒{info.postalCode} {info.address}</td><th>電話番号</th><td>{info.tel ?? '—'}</td></tr>
                  <tr><th>FAX</th><td>{customer.fax ?? '—'}</td><th>請求サイクル</th><td>{customer.billingCycle === 'monthly' ? `月締め（${customer.closingDay ?? '—'}日）` : '都度請求'}</td></tr>
                  <tr><th>支払条件</th><td>{customer.paymentTerms ?? '—'}</td><th>許可・免許情報</th><td>{customer.licenseInfo ?? '—'}</td></tr>
                  <tr><th>備考</th><td colSpan={3}>{customer.note ?? '—'}</td></tr>
                </tbody></table>
              </div>
            )}
          </section>

          <section className="card compact-detail-card">
            <div className="card-header">
              <div><h2 className="card-title">代表医師</h2></div>
              {canEdit ? (
                doctor ? (
                  <div className="inline" style={{ gap: 8 }}>
                    {customer.representativeDoctorId !== doctor.id ? (
                      <button type="button" className="btn btn-secondary btn-sm" onClick={async () => { try { await updateCustomer(customer.id, { representativeDoctorId: doctor.id }); await reload(); setSuccess('代表医師を変更しました'); } catch (caught) { setError(caught instanceof Error ? caught.message : '代表医師を変更できません'); } }}>代表医師に設定</button>
                    ) : null}
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => openDoctorHistory(doctor)}>入力履歴</button>
                    <button type="button" className="btn btn-primary btn-sm" onClick={() => openDoctorModal(doctor)}>編集</button>
                  </div>
                ) : (
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => openDoctorModal(null)}>＋ 医師を登録</button>
                )
              ) : null}
            </div>
            {doctor ? (
              <div className="table-wrap">
                <table className="detail-edit-table"><tbody>
                  <tr><th>医師名</th><td>{doctor.displayName}</td><th>診療科</th><td>{doctor.department ?? '—'}</td></tr>
                  <tr><th>フリガナ</th><td>{doctor.displayNameKana ?? '—'}</td><th>メール</th><td>{doctor.email ?? '—'}</td></tr>
                  <tr><th>電話番号</th><td>{doctor.tel ?? '—'}</td><th>資格</th><td>{doctor.qualifications ?? '—'}</td></tr>
                  <tr><th>医師免許番号</th><td>{doctor.medicalLicenseNo || '未登録'}</td><th>自宅住所</th><td>{doctor.address || '未登録'}</td></tr>
                  <tr>
                    <th>状態</th><td>{doctor.status}</td>
                    <th>免許証</th><td>{doctor.images.some((image) => image.imageType === 'credential') ? '添付済' : '未添付'}</td>
                  </tr>
                </tbody></table>
                {(doctor.medicalLicenseNo ? [] : ['医師免許番号']).concat(doctor.address ? [] : ['自宅住所']).concat(doctor.images.some((image) => image.imageType === 'credential') ? [] : ['医師免許証画像']).length > 0 ? (
                  <p className="field-error">不足しています：{[(doctor.medicalLicenseNo ? '' : '医師免許番号'), (doctor.address ? '' : '自宅住所'), (doctor.images.some((image) => image.imageType === 'credential') ? '' : '医師免許証画像')].filter(Boolean).join('、')}</p>
                ) : null}
                <div className="inline" style={{ justifyContent: 'flex-end', marginTop: 12 }}>
                  <Link className="btn btn-secondary btn-sm" to={`/customers/${customer.id}/doctors/${doctor.id}`}>医師明細</Link>
                </div>
              </div>
            ) : (
              <p className="profile-muted">担当医師は未登録です。</p>
            )}
          </section>

          <section className="card compact-detail-card">
            <div className="card-header">
              <div><h2 className="card-title">請求・締め設定</h2></div>
              {canEdit ? (
                editingBillingSettings ? (
                  <div className="inline" style={{ gap: 8 }}>
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => setEditingBillingSettings(false)}>キャンセル</button>
                    <button type="button" className="btn btn-primary btn-sm" onClick={() => void saveBillingSettings()}>保存</button>
                  </div>
                ) : (
                  <button type="button" className="btn btn-secondary btn-sm" onClick={startBillingSettingsEdit}>編集</button>
                )
              ) : null}
            </div>
            <div className="table-wrap">
              <table className="data-table customer-billing-settings-table">
                <thead>
                  <tr>
                    <th>顧客コード</th>
                    <th>顧客名</th>
                    <th>請求サイクル</th>
                    <th>締め日</th>
                    <th>支払条件</th>
                    <th>請求画面での扱い</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td className="mono">{customer.customerCode}</td>
                    <td>{info.clinicName}</td>
                    <td>
                      {editingBillingSettings ? (
                        <select
                          aria-label="請求サイクル"
                          value={billingSettingsForm.billingCycle}
                          onChange={(event) => setBillingSettingsForm({
                            ...billingSettingsForm,
                            billingCycle: event.target.value as 'per_order' | 'monthly',
                            closingDay: event.target.value === 'monthly' ? billingSettingsForm.closingDay : '',
                          })}
                        >
                          <option value="per_order">都度請求</option>
                          <option value="monthly">月締め</option>
                        </select>
                      ) : customer.billingCycle === 'monthly' ? '月締め' : '都度請求'}
                    </td>
                    <td>
                      {editingBillingSettings ? (
                        <input
                          aria-label="締め日"
                          type="number"
                          min={1}
                          max={31}
                          placeholder="1〜31"
                          disabled={billingSettingsForm.billingCycle !== 'monthly'}
                          value={billingSettingsForm.closingDay}
                          onChange={(event) => setBillingSettingsForm({ ...billingSettingsForm, closingDay: event.target.value })}
                        />
                      ) : customer.billingCycle === 'monthly'
                        ? customer.closingDay === 31
                          ? '月末'
                          : customer.closingDay !== null
                            ? `${customer.closingDay}日`
                            : '未設定'
                        : '—'}
                    </td>
                    <td>
                      {editingBillingSettings ? (
                        <input
                          aria-label="支払条件"
                          value={billingSettingsForm.paymentTerms}
                          onChange={(event) => setBillingSettingsForm({ ...billingSettingsForm, paymentTerms: event.target.value })}
                        />
                      ) : customer.paymentTerms ?? '—'}
                    </td>
                    <td>
                      {(editingBillingSettings ? billingSettingsForm.billingCycle : customer.billingCycle) === 'monthly'
                        ? '月締め顧客に表示'
                        : '受注単位・前請求'}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>

          <section className="card compact-detail-card">
            <div className="card-header">
              <div><h2 className="card-title">配送先一覧</h2></div>
              {canEdit ? <button type="button" className="btn btn-primary btn-sm" onClick={() => openAddressModal('add', null)}>＋ 配送先を追加</button> : null}
            </div>
            <div className="table-wrap">
              <table className="data-table">
                <thead><tr><th>配送先名</th><th>郵便番号</th><th>住所</th><th>受取人</th><th>電話番号</th><th>既定</th><th /></tr></thead>
                <tbody>
                  {addresses.length === 0 ? <tr><td colSpan={7}>配送先がありません</td></tr> : addresses.map((address) => (
                    <tr key={address.id}>
                      <td>{address.shipToName}</td>
                      <td>{address.postalCode}</td>
                      <td>{address.address}</td>
                      <td>{address.recipient ?? '—'}</td>
                      <td>{address.tel}</td>
                      <td>{address.isDefault ? 'はい' : '—'}</td>
                      <td>
                        {canEdit ? (
                          <div className="inline" style={{ gap: 6 }}>
                            <button type="button" className="btn btn-secondary btn-sm" onClick={() => openAddressModal('edit', address)}>編集</button>
                            <button type="button" className="btn btn-danger btn-sm" disabled={address.isDefault} title={address.isDefault ? '既定の配送先は無効化できません' : '無効化'} onClick={() => void deactivateAddress(address)}>無効化</button>
                          </div>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="card compact-detail-card">
            <div className="card-header"><div><h2 className="card-title">顧客名称</h2></div></div>
            <div className="alias-list">
              {aliases.filter((item) => item.isActive).map((item) => (
                <span key={item.id}>
                  <small>{aliasKindUsage[item.aliasKind]}</small>
                  {item.alias}
                </span>
              ))}
            </div>
            {canEdit ? (
              <form className="alias-form" onSubmit={submitAlias}>
                <select aria-label="名称の種類" value={aliasKind} onChange={(event) => setAliasKind(event.target.value as CustomerAliasKind)}>
                  {aliasKindOptions.map((option) => <option key={option.code} value={option.code}>{option.label}</option>)}
                </select>
                <input aria-label="追加する顧客名称" value={alias} onChange={(event) => setAlias(event.target.value)} placeholder="追加する顧客名称" required />
                <button className="profile-button" disabled={aliasSaving}>{aliasSaving ? '追加中…' : '名称を追加'}</button>
              </form>
            ) : null}
          </section>
      </>

      {addressModal ? (
        <div className="app-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setAddressModal(null); }}>
          <form className="app-modal app-modal-wide" onSubmit={saveAddress} role="dialog" aria-modal="true" aria-label="配送先の編集">
            <div className="app-modal-header">
              <h2>{addressModal.mode === 'edit' ? '配送先を編集' : '配送先を追加'}</h2>
              <button type="button" className="app-modal-close" onClick={() => setAddressModal(null)}>×</button>
            </div>
            {addressError ? <ErrorView message={addressError} /> : null}
            <div className="form-grid">
              <div className="field"><label className="required">配送先名</label><input value={addressForm.shipToName} onChange={(event) => setAddressForm({ ...addressForm, shipToName: event.target.value })} /></div>
              <div className="field"><label className="required">郵便番号</label><input value={addressForm.postalCode} onChange={(event) => setAddressForm({ ...addressForm, postalCode: event.target.value })} /></div>
              <div className="field span-2"><label className="required">住所</label><input value={addressForm.address} onChange={(event) => setAddressForm({ ...addressForm, address: event.target.value })} /></div>
              <div className="field"><label>受取人</label><input value={addressForm.recipient} onChange={(event) => setAddressForm({ ...addressForm, recipient: event.target.value })} /></div>
              <div className="field"><label className="required">電話番号</label><input value={addressForm.tel} onChange={(event) => setAddressForm({ ...addressForm, tel: event.target.value })} /></div>
              <div className="field span-2"><label>配送時の注意</label><input value={addressForm.deliveryNote} onChange={(event) => setAddressForm({ ...addressForm, deliveryNote: event.target.value })} /></div>
              <div className="field">
                <label className="checkbox-item address-default-checkbox">
                  <input type="checkbox" checked={addressForm.isDefault} disabled={addressModal.address?.isDefault && !addressForm.isDefault} onChange={(event) => setAddressForm({ ...addressForm, isDefault: event.target.checked })} />
                  既定の配送先にする
                </label>
              </div>
            </div>
            <div className="app-modal-actions">
              <button type="button" className="btn btn-secondary" onClick={() => setAddressModal(null)}>キャンセル</button>
              <button className="btn btn-primary">保存</button>
            </div>
          </form>
        </div>
      ) : null}


      {showDoctor ? (
        <div className="app-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setShowDoctor(false); }}>
          <form className="app-modal app-modal-wide" onSubmit={saveDoctor} role="dialog" aria-modal="true" aria-label="医師の登録">
            <div className="app-modal-header">
              <h2>{doctorEdit ? '医師を編集' : '医師を登録'}</h2>
              <button type="button" className="app-modal-close" onClick={() => setShowDoctor(false)}>×</button>
            </div>
            <div className="doctor-form modal-doctor-form">
              <label><span>医師名 *</span><input required value={doctorForm.displayName} onChange={(event) => setDoctorForm({ ...doctorForm, displayName: event.target.value })} /></label>
              <label><span>フリガナ</span><input value={doctorForm.displayNameKana} onChange={(event) => setDoctorForm({ ...doctorForm, displayNameKana: event.target.value })} /></label>
              <label><span>診療科</span><input value={doctorForm.department} onChange={(event) => setDoctorForm({ ...doctorForm, department: event.target.value })} /></label>
              <label><span>メール</span><input value={doctorForm.email} onChange={(event) => setDoctorForm({ ...doctorForm, email: event.target.value })} /></label>
              <label><span>電話番号</span><input value={doctorForm.tel} onChange={(event) => setDoctorForm({ ...doctorForm, tel: event.target.value })} /></label>
              <label><span>資格</span><input value={doctorForm.qualifications} onChange={(event) => setDoctorForm({ ...doctorForm, qualifications: event.target.value })} /></label>
              <label><span>医師免許番号</span><input value={doctorForm.medicalLicenseNo} onChange={(event) => setDoctorForm({ ...doctorForm, medicalLicenseNo: event.target.value })} /></label>
              <label><span>生年月日</span><input type="date" value={doctorForm.birthDate ?? ''} onChange={(event) => setDoctorForm({ ...doctorForm, birthDate: event.target.value || null })} /></label>
              <label><span>性別</span><select value={doctorForm.gender ?? ''} onChange={(event) => setDoctorForm({ ...doctorForm, gender: (event.target.value || null) as Doctor['gender'] })}><option value="">未選択</option><option value="male">男性</option><option value="female">女性</option><option value="other">その他</option><option value="undisclosed">非公開</option></select></label>
              <label className="wide"><span>医師住所</span><input value={doctorForm.address} onChange={(event) => setDoctorForm({ ...doctorForm, address: event.target.value })} /></label>
              <label><span>適用開始日 *</span><input type="date" required value={doctorEffectiveFrom} onChange={(event) => setDoctorEffectiveFrom(event.target.value)} /></label>
              {!doctorEdit ? <label className="wide"><span>医師免許証（画像・5MB以下）</span><input type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => setLicense(event.target.files?.[0] ?? null)} /></label> : null}
            </div>
            <div className="app-modal-actions">
              <button type="button" className="btn btn-secondary" onClick={() => setShowDoctor(false)}>キャンセル</button>
              <button className="btn btn-primary">{doctorEdit ? '医師を更新' : '医師を登録'}</button>
            </div>
          </form>
        </div>
      ) : null}

      <InformationHistoryDialog
        open={historyTarget !== null}
        target={historyTarget}
        onClose={() => setHistoryTarget(null)}
        onChanged={reload}
      />
    </main>
  );
}
export function DoctorProfilePage() {
  const { customerId, doctorId } = useParams();
  const navigate = useNavigate();
  const [doctor, setDoctor] = useState<Doctor | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [historyTarget, setHistoryTarget] = useState<HistoryTarget | null>(null);
  const actor = useAuthStore((state) => state.actor);
  const canEdit = actor?.role !== 'sales';
  const reload = () => doctorId ? getDoctor(doctorId).then(setDoctor) : Promise.resolve();
  useEffect(() => {
    reload().catch((caught) => setError(caught.message)).finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doctorId]);

  if (loading) return <main className="page medical-page"><Loading /></main>;
  if (error || !doctor) return <main className="page medical-page"><ErrorView message={error || '医師が見つかりません'} /></main>;
  const gender = { male: '男性', female: '女性', other: 'その他', undisclosed: '非公開' } as const;
  const facts: Array<[string, string | null]> = [
    ['メール', doctor.email], ['電話番号', doctor.tel], ['生年月日', doctor.birthDate],
    ['性別', doctor.gender ? gender[doctor.gender] : null], ['住所', doctor.address],
    ['プロフィール', doctor.profile], ['所属学会', doctor.affiliations], ['資格', doctor.qualifications],
    ['専門領域', doctor.specialty], ['診療スタイル', doctor.treatmentStyle], ['メッセージ', doctor.message],
  ];
  return (
    <main className="page medical-page compact-medical">
      <button className="back-link" onClick={() => navigate(-1)}>← 顧客明細に戻る</button>
      <section className="card compact-detail-card">
        <div className="card-header">
          <div><h1>{doctor.department && `${doctor.department} `}{doctor.displayName}</h1><p>{doctor.displayNameKana}</p></div>
          <div className="inline" style={{ gap: 8 }}>
            <span className="status-badge">● {doctor.status}</span>
            {canEdit ? <button type="button" className="btn btn-secondary btn-sm" onClick={() => setHistoryTarget({
              kind: 'doctor', id: doctor.id, title: doctor.displayName,
              defaultDoctor: { displayName: doctor.displayName, address: doctor.address, tel: doctor.tel },
            })}>入力履歴</button> : null}
          </div>
        </div>
        <table className="detail-edit-table"><tbody>
          {facts.map(([label, value]) => <tr key={label}><th>{label}</th><td>{value || '—'}</td></tr>)}
        </tbody></table>
        <div className="compact-subsection">
          <h2>医師免許証・添付書類</h2>
          <ImageGallery images={doctor.images} empty="添付書類はありません。" />
          {canEdit && doctorId ? <ImageUploader doctorId={doctorId} onDone={async () => { await reload(); }} /> : null}
        </div>
      </section>
      <Link to={`/customers/${customerId}`} className="back-link">顧客明細へ戻る</Link>
      <InformationHistoryDialog
        open={historyTarget !== null}
        target={historyTarget}
        onClose={() => setHistoryTarget(null)}
        onChanged={reload}
      />
    </main>
  );
}
