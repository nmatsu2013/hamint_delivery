import { useMemo, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ErrorAlert, ErrorToast, LoadingState, SuccessAlert } from '../components/elements/StateViews';
import { createTodo, getTodos, regenerateTodos, setTodoCompleted, type TodoProcess } from '../features/todos/api/todoApi';
import { getCustomers } from '../features/master/api/masterApi';
import { getSalesOrders } from '../features/salesOrders/api/salesOrdersApi';
import '../styles/todo.css';

const PROCESS_LABEL:Record<TodoProcess,string>={purchase:'発注',billing_payment:'請求・入金',import_delivery:'輸入・配送'};
type Filter='all'|TodoProcess;

export function TodoPage(){
 const client=useQueryClient();
 const query=useQuery({queryKey:['todos'],queryFn:getTodos,refetchOnWindowFocus:true});
 const[filter,setFilter]=useState<Filter>('all');const[actionFilter,setActionFilter]=useState('');const[search,setSearch]=useState('');const[dueDate,setDueDate]=useState('');
 const[showCreate,setShowCreate]=useState(false);const[process,setProcess]=useState<TodoProcess>('purchase');const[title,setTitle]=useState('');const[detail,setDetail]=useState('');const[taskDueDate,setTaskDueDate]=useState(todayTokyo());const[dueTime,setDueTime]=useState('10:00');const[customerId,setCustomerId]=useState('');const[salesOrderId,setSalesOrderId]=useState('');const[message,setMessage]=useState<string|null>(null);const[actionError,setActionError]=useState<unknown>(null);
 const customers=useQuery({queryKey:['customers','todo-create'],queryFn:getCustomers,enabled:showCreate});
 const orders=useQuery({queryKey:['sales-orders','todo-create',customerId],queryFn:()=>getSalesOrders({customerId,limit:200}),enabled:showCreate&&Boolean(customerId)});
 const incompleteOrders=useMemo(()=>(orders.data?.items??[]).filter(order=>order.status!=='完了'&&order.status!=='取消'),[orders.data]);
 const createMutation=useMutation({mutationFn:createTodo,onSuccess:async()=>{setShowCreate(false);setMessage('追加しました');setTitle('');setDetail('');setCustomerId('');setSalesOrderId('');setTaskDueDate(todayTokyo());setDueTime('10:00');setActionError(null);await client.invalidateQueries({queryKey:['todos']})},onError:setActionError});
 const completeMutation=useMutation({mutationFn:(id:string)=>setTodoCompleted(id,true),onSuccess:async()=>{setMessage('完了にしました');setActionError(null);await client.invalidateQueries({queryKey:['todos']})},onError:setActionError});
 const regenerateMutation=useMutation({mutationFn:regenerateTodos,onSuccess:async()=>{setMessage('タスクを自動作成しました');setActionError(null);await client.invalidateQueries({queryKey:['todos']})},onError:setActionError});
 const items=(query.data?.items??[]).filter(task=>task.status==='open');
 const actionOptions=useMemo(()=>[...new Set(items.map(task=>task.detail??task.title).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'ja')),[items]);
 const filtered=useMemo(()=>items.filter(task=>(filter==='all'||task.process===filter)&&(!actionFilter||(task.detail??task.title)===actionFilter)&&(!dueDate||task.dueDate===dueDate)&&`${task.detail??task.title}${task.customerName??''}${task.orderNo??''}${task.productSummary??''}`.toLowerCase().includes(search.toLowerCase())).sort((a,b)=>`${a.dueDate}${a.dueTime}`.localeCompare(`${b.dueDate}${b.dueTime}`)),[items,filter,actionFilter,dueDate,search]);
 const submit=(event:FormEvent)=>{event.preventDefault();createMutation.mutate({process,title,detail:detail||undefined,dueDate:taskDueDate,dueTime,customerId:customerId||undefined,salesOrderId:salesOrderId||undefined})};
 return <main className="page todo-page">
  {message?<SuccessAlert message={message} onDismiss={()=>setMessage(null)}/>:null}
  {actionError?<ErrorToast error={actionError} onDismiss={()=>setActionError(null)}/>:null}
  <section className="todo-heading"><div className="todo-heading-actions"><button type="button" className="btn btn-primary todo-create-button" onClick={()=>{setActionError(null);setShowCreate(true)}}>＋ 新規作成</button><button type="button" className="btn btn-secondary todo-regenerate-button" disabled={regenerateMutation.isPending} onClick={()=>regenerateMutation.mutate()}>{regenerateMutation.isPending?'チェック中…':'タスクを自動作成'}</button></div><div><div className="todo-title-line"><h1>タスク一覧</h1><strong>{items.length} 件</strong></div><p>納品希望日、受注日、発注日から、対応が必要な作業を自動で並べています。</p></div></section>
  {query.isLoading?<LoadingState/>:null}{query.error?<ErrorAlert error={query.error}/>:null}
  {query.data?<section className="card todo-board"><div className="todo-toolbar"><div className="todo-filter-row"><div className="todo-filters" role="tablist" aria-label="タスクの工程"><FilterButton active={filter==='all'} onClick={()=>setFilter('all')} label="すべて" count={items.length}/>{(['purchase','import_delivery','billing_payment'] as TodoProcess[]).map(p=><FilterButton key={p} active={filter===p} onClick={()=>setFilter(p)} label={PROCESS_LABEL[p]} count={items.filter(t=>t.process===p).length}/>)}</div><label className="todo-action-filter"><span>やること</span><select value={actionFilter} onChange={event=>setActionFilter(event.target.value)}><option value="">すべてのやること</option>{actionOptions.map(action=><option key={action} value={action}>{action}</option>)}</select></label></div><div className="todo-tools"><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="顧客名・受注番号・製品名"/><label><span>期限日</span><input type="date" value={dueDate} onChange={e=>setDueDate(e.target.value)}/></label>{dueDate?<button className="btn btn-secondary btn-sm" onClick={()=>setDueDate('')}>期限日を解除</button>:null}</div></div>
   <div className="todo-table-wrap"><table className="todo-table"><thead><tr><th>期限</th><th>工程</th><th>顧客</th><th>やること</th><th>受注番号</th><th>製品・数量</th><th>希望納期</th><th/></tr></thead><tbody>{filtered.map(task=><tr key={task.id}><td className="todo-due">{formatDate(task.dueDate)}</td><td><span className={`todo-process ${task.process}`}>{PROCESS_LABEL[task.process]}</span></td><td className="todo-customer">{task.customerName??'—'}</td><td>{task.detail??task.title}</td><td className="mono">{task.orderNo??'—'}</td><td>{task.productSummary??'—'}</td><td>{formatDate(task.requestedDate)}</td><td><button type="button" className="btn btn-primary btn-sm todo-complete-button" disabled={completeMutation.isPending} onClick={()=>completeMutation.mutate(task.id)}>完了にする ✓</button></td></tr>)}</tbody></table>{filtered.length===0?<div className="empty-state">条件に一致するタスクはありません</div>:null}</div>
  </section>:null}
  {showCreate?<div className="app-modal-backdrop" role="presentation" onMouseDown={event=>{if(event.target===event.currentTarget&&!createMutation.isPending)setShowCreate(false)}}><form className="app-modal app-modal-wide todo-create-drawer" role="dialog" aria-modal="true" aria-labelledby="todo-create-title" onSubmit={submit}>
   <div className="app-modal-header todo-create-header"><div><h2 id="todo-create-title">タスクを新規作成</h2><p>対応内容と期限を入力してください。</p></div><button type="button" className="app-modal-close" disabled={createMutation.isPending} onClick={()=>setShowCreate(false)} aria-label="新規作成を閉じる">×</button></div>
   <div className="todo-create-body"><section className="todo-create-section"><div className="form-grid">
    <div className="field"><label htmlFor="todoProcess" className="required">工程</label><select id="todoProcess" value={process} onChange={event=>setProcess(event.target.value as TodoProcess)}><option value="purchase">発注</option><option value="import_delivery">輸入・配送</option><option value="billing_payment">請求・入金</option></select></div>
    <div className="field"><label htmlFor="todoCustomer">顧客名</label><select id="todoCustomer" value={customerId} onChange={event=>{setCustomerId(event.target.value);setSalesOrderId('')}}><option value="">顧客を選択してください</option>{(customers.data?.items??[]).map(customer=><option key={customer.id} value={customer.id}>{customer.clinicName}（{customer.customerCode}）</option>)}</select></div>
    <div className="field span-2"><label htmlFor="todoOrder">関連する未完了の受注（任意）</label><select id="todoOrder" value={salesOrderId} onChange={event=>setSalesOrderId(event.target.value)} disabled={!customerId||orders.isLoading}><option value="">{!customerId?'先に顧客を選択してください':orders.isLoading?'受注を読み込み中…':incompleteOrders.length===0?'未完了の受注はありません':'紐付けない'}</option>{incompleteOrders.map(order=><option key={order.id} value={order.id}>{order.orderNo}：{order.mainProductName}（{order.status}）</option>)}</select></div>
    <div className="field span-2"><label htmlFor="todoTitle" className="required">やること</label><input id="todoTitle" value={title} onChange={event=>setTitle(event.target.value)} placeholder="例：メーカーへ納期を確認する" required maxLength={200}/></div>
    <div className="field span-2"><label htmlFor="todoDetail">詳細</label><textarea id="todoDetail" value={detail} onChange={event=>setDetail(event.target.value)} placeholder="作業手順や確認事項を入力" maxLength={2000}/></div>
    <div className="field"><label htmlFor="todoDueDate" className="required">期限日</label><input id="todoDueDate" type="date" value={taskDueDate} onChange={event=>setTaskDueDate(event.target.value)} required/></div>
    <div className="field"><label htmlFor="todoDueTime">期限時刻</label><input id="todoDueTime" type="time" value={dueTime} onChange={event=>setDueTime(event.target.value)}/></div>
   </div></section></div>
   <div className="app-modal-actions todo-create-actions"><button type="button" className="btn btn-secondary" disabled={createMutation.isPending} onClick={()=>setShowCreate(false)}>キャンセル</button><button type="submit" className="btn btn-primary" disabled={createMutation.isPending||!title.trim()||!taskDueDate}>{createMutation.isPending?'追加中…':'追加する'}</button></div>
  </form></div>:null}
 </main>
}
function FilterButton({active,onClick,label,count}:{active:boolean;onClick:()=>void;label:string;count:number}){return <button type="button" role="tab" aria-selected={active} className={active?'active':''} onClick={onClick}><span>{label}</span><strong>{count}</strong></button>}
function formatDate(value:string|null){return value?value.replaceAll('-','/'):'—'}
function todayTokyo(){return new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Tokyo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())}
