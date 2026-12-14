import { useMemo, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ErrorAlert, ErrorToast, LoadingState, SuccessAlert } from '../components/elements/StateViews';
import { createTodo, getTodos, regenerateTodos, setTodoCompleted, updateTodo, type SaveTodoPayload, type TodoProcess, type TodoTask, type TodoTaskKind } from '../features/todos/api/todoApi';
import { getCustomers } from '../features/master/api/masterApi';
import { getSalesOrders } from '../features/salesOrders/api/salesOrdersApi';
import type { SalesOrderSummary } from '../types/api';
import '../styles/todo.css';

const PROCESS_LABEL: Record<TodoProcess, string> = { purchase: '発注', billing_payment: '請求・入金', import_delivery: '輸入・配送' };
const TASK_KIND_LABEL: Record<TodoTaskKind, string> = { auto: '自動作成タスク', message: '伝言タスク' };
type Filter = 'all' | TodoProcess;

export function TodoPage() {
  const client = useQueryClient();
  const query = useQuery({ queryKey: ['todos'], queryFn: getTodos, refetchOnWindowFocus: true });
  const [filter, setFilter] = useState<Filter>('all');
  const [actionFilter, setActionFilter] = useState('');
  const [search, setSearch] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [process, setProcess] = useState<TodoProcess>('purchase');
  const [taskKind, setTaskKind] = useState<TodoTaskKind>('message');
  const [title, setTitle] = useState('');
  const [detail, setDetail] = useState('');
  const [messageSender, setMessageSender] = useState('');
  const [messageRecipient, setMessageRecipient] = useState('');
  const [taskDueDate, setTaskDueDate] = useState(todayTokyo());
  const [dueTime, setDueTime] = useState('10:00');
  const [customerId, setCustomerId] = useState('');
  const [salesOrderId, setSalesOrderId] = useState('');
  const [orderNoInput, setOrderNoInput] = useState('');
  const [selectedOrder, setSelectedOrder] = useState<SalesOrderSummary | null>(null);
  const [showOrderList, setShowOrderList] = useState(false);
  const [isFindingOrder, setIsFindingOrder] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<unknown>(null);

  const customers = useQuery({ queryKey: ['customers', 'todo-create'], queryFn: getCustomers, enabled: showCreate });
  const orderListQuery = useQuery({
    queryKey: ['sales-orders', 'todo-picker', customerId],
    queryFn: () => getSalesOrders({ customerId: customerId || undefined, limit: 200 }),
    enabled: showCreate && showOrderList,
  });
  const selectableOrders = useMemo(() => (orderListQuery.data?.items ?? []).filter(isIncompleteOrder), [orderListQuery.data]);

  const resetCreateForm = () => {
    setEditingTaskId(null);
    setTaskKind('message'); setProcess('purchase'); setTitle(''); setDetail(''); setMessageSender(''); setMessageRecipient(''); setCustomerId('');
    setSalesOrderId(''); setOrderNoInput(''); setSelectedOrder(null); setShowOrderList(false);
    setTaskDueDate(todayTokyo()); setDueTime('10:00');
  };
  const saveMutation = useMutation({
    mutationFn: (payload: SaveTodoPayload) => editingTaskId ? updateTodo(editingTaskId, payload) : createTodo(payload),
    onSuccess: async () => { const edited = Boolean(editingTaskId); setShowCreate(false); setMessage(edited ? '更新しました' : '追加しました'); resetCreateForm(); setActionError(null); await client.invalidateQueries({ queryKey: ['todos'] }); },
    onError: setActionError,
  });
  const completeMutation = useMutation({ mutationFn: (id: string) => setTodoCompleted(id, true), onSuccess: async () => { setMessage('完了にしました'); setActionError(null); await client.invalidateQueries({ queryKey: ['todos'] }); }, onError: setActionError });
  const regenerateMutation = useMutation({ mutationFn: regenerateTodos, onSuccess: async () => { setMessage('タスクを自動作成しました'); setActionError(null); await client.invalidateQueries({ queryKey: ['todos'] }); }, onError: setActionError });

  const items = (query.data?.items ?? []).filter((task) => task.status === 'open');
  const actionOptions = useMemo(() => [...new Set(items.map((task) => task.detail ?? task.title).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'ja')), [items]);
  const filtered = useMemo(() => items.filter((task) => (filter === 'all' || task.process === filter)
    && (!actionFilter || (task.detail ?? task.title) === actionFilter)
    && (!dueDate || task.dueDate === dueDate)
    && `${task.detail ?? task.title}${task.customerName ?? ''}${task.orderNo ?? ''}${task.productSummary ?? ''}`.toLowerCase().includes(search.toLowerCase()))
    .sort((a, b) => `${a.dueDate}${a.dueTime}`.localeCompare(`${b.dueDate}${b.dueTime}`)), [items, filter, actionFilter, dueDate, search]);

  const chooseOrder = (order: SalesOrderSummary) => {
    setSelectedOrder(order); setSalesOrderId(order.id); setOrderNoInput(order.orderNo); setCustomerId(order.customerId); setActionError(null);
  };
  const openEdit = (task: TodoTask) => {
    setEditingTaskId(task.id); setProcess(task.process); setTaskKind(task.taskKind); setTitle(task.title); setDetail(task.detail ?? '');
    setMessageSender(task.messageSender ?? ''); setMessageRecipient(task.messageRecipient ?? ''); setTaskDueDate(task.dueDate); setDueTime(task.dueTime || '10:00');
    setCustomerId(task.customerId ?? ''); setSalesOrderId(task.salesOrderId ?? ''); setOrderNoInput(task.orderNo ?? ''); setSelectedOrder(null); setShowOrderList(false);
    setActionError(null); setShowCreate(true);
  };
  const findOrder = async () => {
    const orderNo = orderNoInput.trim();
    if (!orderNo) { setActionError(new Error('受注番号を入力してください')); return; }
    setIsFindingOrder(true); setActionError(null);
    try {
      const result = await getSalesOrders({ search: orderNo, limit: 100 });
      const found = result.items.find((order) => order.orderNo.toLowerCase() === orderNo.toLowerCase());
      if (!found) throw new Error(`受注番号「${orderNo}」が見つかりません`);
      if (!isIncompleteOrder(found)) throw new Error(`受注番号「${orderNo}」は完了または取消済みです`);
      chooseOrder(found);
    } catch (error) { setSelectedOrder(null); setSalesOrderId(''); setActionError(error); }
    finally { setIsFindingOrder(false); }
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (orderNoInput.trim() && !salesOrderId) { setActionError(new Error('受注番号の右にある「探す」を押して、受注を確定してください')); return; }
    if (taskKind === 'message' && !messageSender.trim()) { setActionError(new Error('作成者を入力してください')); return; }
    saveMutation.mutate({ process, taskKind, title, detail: detail || undefined, messageSender: messageSender || undefined, messageRecipient: messageRecipient || undefined, dueDate: taskDueDate, dueTime, customerId: customerId || undefined, salesOrderId: salesOrderId || undefined });
  };

  return <main className="page todo-page">
    {message ? <SuccessAlert message={message} onDismiss={() => setMessage(null)} /> : null}
    {actionError ? <ErrorToast error={actionError} onDismiss={() => setActionError(null)} /> : null}
    <section className="todo-heading"><div className="todo-heading-actions"><button type="button" className="btn btn-primary todo-create-button" onClick={() => { resetCreateForm(); setActionError(null); setShowCreate(true); }}>＋ 新規作成</button><button type="button" className="btn btn-secondary todo-regenerate-button" disabled={regenerateMutation.isPending} onClick={() => regenerateMutation.mutate()}>{regenerateMutation.isPending ? 'チェック中…' : 'タスクを自動作成'}</button></div><div><div className="todo-title-line"><h1>タスク一覧</h1><strong>{items.length} 件</strong></div><p>納品希望日、受注日、発注日から、対応が必要な作業を自動で並べています。</p></div></section>
    {query.isLoading ? <LoadingState /> : null}{query.error ? <ErrorAlert error={query.error} /> : null}
    {query.data ? <section className="card todo-board"><div className="todo-toolbar"><div className="todo-filter-row"><div className="todo-filters" role="tablist" aria-label="タスクの工程"><FilterButton active={filter === 'all'} onClick={() => setFilter('all')} label="すべて" count={items.length} />{(['purchase', 'import_delivery', 'billing_payment'] as TodoProcess[]).map((item) => <FilterButton key={item} active={filter === item} onClick={() => setFilter(item)} label={PROCESS_LABEL[item]} count={items.filter((task) => task.process === item).length} />)}</div><label className="todo-action-filter"><span>やること</span><select value={actionFilter} onChange={(event) => setActionFilter(event.target.value)}><option value="">すべてのやること</option>{actionOptions.map((action) => <option key={action} value={action}>{action}</option>)}</select></label></div><div className="todo-tools"><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="顧客名・受注番号・製品名" /><label><span>期限日</span><input type="date" value={dueDate} onChange={(event) => setDueDate(event.target.value)} /></label>{dueDate ? <button className="btn btn-secondary btn-sm" onClick={() => setDueDate('')}>期限日を解除</button> : null}</div></div>
      <div className="todo-table-wrap"><table className="todo-table"><thead><tr><th>期限</th><th>種別</th><th>作成者</th><th>宛先</th><th>工程</th><th>顧客</th><th>やること</th><th>受注番号</th><th>製品・数量</th><th>希望納期</th><th /></tr></thead><tbody>{filtered.map((task) => <tr key={task.id}><td className="todo-due">{formatDate(task.dueDate)}</td><td><span className={`todo-kind ${task.taskKind}`}>{TASK_KIND_LABEL[task.taskKind]}</span></td><td>{task.messageSender ?? '—'}</td><td>{task.messageRecipient ?? '—'}</td><td><span className={`todo-process ${task.process}`}>{PROCESS_LABEL[task.process]}</span></td><td className="todo-customer">{task.customerName ?? '—'}</td><td>{task.detail ?? task.title}</td><td className="mono">{task.orderNo ?? '—'}</td><td>{task.productSummary ?? '—'}</td><td>{formatDate(task.requestedDate)}</td><td><div className="todo-row-actions"><button type="button" className="btn btn-secondary btn-sm" onClick={() => openEdit(task)}>編集</button><button type="button" className="btn btn-primary btn-sm todo-complete-button" disabled={completeMutation.isPending} onClick={() => completeMutation.mutate(task.id)}>完了にする ✓</button></div></td></tr>)}</tbody></table>{filtered.length === 0 ? <div className="empty-state">条件に一致するタスクはありません</div> : null}</div>
    </section> : null}
    {showCreate ? <div className="app-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !saveMutation.isPending) setShowCreate(false); }}><form className="app-modal app-modal-wide todo-create-drawer" role="dialog" aria-modal="true" aria-labelledby="todo-create-title" onSubmit={submit}>
      <div className="app-modal-header todo-create-header"><div><h2 id="todo-create-title">{editingTaskId ? 'タスクを編集' : 'タスクを新規作成'}</h2><p>対応内容と期限を入力してください。</p></div><button type="button" className="app-modal-close" disabled={saveMutation.isPending} onClick={() => setShowCreate(false)} aria-label={editingTaskId ? '編集を閉じる' : '新規作成を閉じる'}>×</button></div>
      <div className="todo-create-body"><section className="todo-create-section"><div className="form-grid">
        <div className="field"><label htmlFor="todoTaskKind" className="required">タスク種別</label><select id="todoTaskKind" value={taskKind} onChange={(event) => setTaskKind(event.target.value as TodoTaskKind)}><option value="message">伝言タスク</option><option value="auto">自動作成タスク</option></select></div>
        <div className="field"><label htmlFor="todoProcess" className="required">工程</label><select id="todoProcess" value={process} onChange={(event) => setProcess(event.target.value as TodoProcess)}><option value="purchase">発注</option><option value="import_delivery">輸入・配送</option><option value="billing_payment">請求・入金</option></select></div>
        {taskKind === 'message' ? <><div className="field"><label htmlFor="todoMessageSender" className="required">作成者</label><input id="todoMessageSender" value={messageSender} onChange={(event) => setMessageSender(event.target.value)} required maxLength={100} /></div><div className="field"><label htmlFor="todoMessageRecipient">宛先</label><input id="todoMessageRecipient" value={messageRecipient} onChange={(event) => setMessageRecipient(event.target.value)} maxLength={100} /></div></> : null}
        <div className="field span-2"><label htmlFor="todoCustomer">顧客名</label><select id="todoCustomer" value={customerId} onChange={(event) => { setCustomerId(event.target.value); setSalesOrderId(''); setSelectedOrder(null); setOrderNoInput(''); }}><option value="">顧客を選択してください</option>{(customers.data?.items ?? []).map((customer) => <option key={customer.id} value={customer.id}>{customer.clinicName}（{customer.customerCode}）</option>)}</select></div>
        <div className="field span-2 todo-related-order-field"><label htmlFor="todoOrderNo">関連する未完了の受注（任意）</label><div className="todo-order-lookup-row"><input id="todoOrderNo" value={orderNoInput} onChange={(event) => { setOrderNoInput(event.target.value); if (event.target.value.trim().toLowerCase() !== selectedOrder?.orderNo.toLowerCase()) { setSelectedOrder(null); setSalesOrderId(''); } }} placeholder="受注番号を入力" /><button type="button" className="btn btn-primary" disabled={isFindingOrder || !orderNoInput.trim()} onClick={findOrder}>{isFindingOrder ? '検索中…' : '探す'}</button><button type="button" className="btn btn-secondary" onClick={() => setShowOrderList((value) => !value)}>{showOrderList ? '一覧を閉じる' : '一覧から選択'}</button>{selectedOrder ? <span className="todo-order-summary"><strong>{selectedOrder.orderNo}</strong>：{selectedOrder.mainProductName}（{selectedOrder.status}）</span> : null}</div>
          {showOrderList ? <OrderPickerTable orders={selectableOrders} loading={orderListQuery.isLoading} error={orderListQuery.error} selectedId={salesOrderId} onSelect={(order) => { chooseOrder(order); setShowOrderList(false); }} /> : null}</div>
        <div className="field span-2"><label htmlFor="todoTitle" className="required">やること</label><input id="todoTitle" value={title} onChange={(event) => setTitle(event.target.value)} placeholder="例：メーカーへ納期を確認する" required maxLength={200} /></div>
        <div className="field span-2"><label htmlFor="todoDetail">詳細</label><textarea id="todoDetail" value={detail} onChange={(event) => setDetail(event.target.value)} placeholder="作業手順や確認事項を入力" maxLength={2000} /></div>
        <div className="field"><label htmlFor="todoDueDate" className="required">期限日</label><input id="todoDueDate" type="date" value={taskDueDate} onChange={(event) => setTaskDueDate(event.target.value)} required /></div><div className="field"><label htmlFor="todoDueTime">期限時刻</label><input id="todoDueTime" type="time" value={dueTime} onChange={(event) => setDueTime(event.target.value)} /></div>
      </div></section></div>
      <div className="app-modal-actions todo-create-actions"><button type="button" className="btn btn-secondary" disabled={saveMutation.isPending} onClick={() => setShowCreate(false)}>キャンセル</button><button type="submit" className="btn btn-primary" disabled={saveMutation.isPending || !title.trim() || !taskDueDate || (taskKind === 'message' && !messageSender.trim())}>{saveMutation.isPending ? '保存中…' : editingTaskId ? '保存する' : '追加する'}</button></div>
    </form></div> : null}
  </main>;
}

function OrderPickerTable({ orders, loading, error, selectedId, onSelect }: { orders: SalesOrderSummary[]; loading: boolean; error: unknown; selectedId: string; onSelect: (order: SalesOrderSummary) => void }) {
  if (loading) return <div className="todo-order-picker-state">受注一覧を読み込み中…</div>;
  if (error) return <div className="todo-order-picker-state error">受注一覧を取得できませんでした</div>;
  return <div className="todo-order-picker"><div className="todo-order-picker-heading"><strong>未完了の受注一覧</strong><span>{orders.length}件</span></div><div className="todo-order-picker-scroll"><table><thead><tr><th>選択</th><th>受注日</th><th>受注番号</th><th>状態</th><th>顧客</th><th>配送先</th><th>主な製品</th><th>数量</th><th>金額（税抜）</th><th>希望納期</th></tr></thead><tbody>{orders.map((order) => <tr key={order.id} className={selectedId === order.id ? 'selected' : ''}><td><button type="button" className={`btn btn-sm ${selectedId === order.id ? 'btn-primary' : 'btn-secondary'}`} onClick={() => onSelect(order)}>{selectedId === order.id ? '選択中' : '選択'}</button></td><td>{formatDate(order.orderDate)}</td><td className="mono">{order.orderNo}</td><td>{order.status}</td><td>{order.customerName}</td><td>{order.shipToName}</td><td>{order.mainProductName}</td><td>{order.quantity}</td><td>{formatMoney(order.totalAmount, order.currency)}</td><td>{formatDate(order.requestedDate)}</td></tr>)}</tbody></table></div>{orders.length === 0 ? <div className="todo-order-picker-state">該当する未完了の受注はありません</div> : null}</div>;
}
function FilterButton({ active, onClick, label, count }: { active: boolean; onClick: () => void; label: string; count: number }) { return <button type="button" role="tab" aria-selected={active} className={active ? 'active' : ''} onClick={onClick}><span>{label}</span><strong>{count}</strong></button>; }
function isIncompleteOrder(order: SalesOrderSummary) { return order.status !== '完了' && order.status !== '取消'; }
function formatDate(value: string | null) { return value ? value.replaceAll('-', '/') : '—'; }
function formatMoney(value: number, currency: string) { return new Intl.NumberFormat('ja-JP', { style: 'currency', currency: currency || 'JPY', maximumFractionDigits: 0 }).format(value); }
function todayTokyo() { return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Tokyo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()); }
