import { useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { getCustomers } from '../../master/api/masterApi';
import { getSalesOrders } from '../../salesOrders/api/salesOrdersApi';
import { currentDateString, formatCurrency, formatDate } from '../../../lib/format';
import { getDeliverySchedule } from '../api/shipmentsApi';
import { ErrorAlert, LoadingState } from '../../../components/elements/StateViews';
import type { DeliverySchedule } from '../../../types/api';

const WEEKDAYS = ['日', '月', '火', '水', '木', '金', '土'];
const STATUS_LABEL = {
  scheduled: '予定',
  delivering: '配送中',
  delivered: '配送済',
  cancelled: '取消',
} as const;

function parseDate(value: string): Date {
  return new Date(`${value}T00:00:00+09:00`);
}

function dateValue(date: Date): string {
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Tokyo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

function addDays(value: string, days: number): string {
  const date = parseDate(value);
  date.setUTCDate(date.getUTCDate() + days);
  return dateValue(date);
}

function mondayOf(value: string): string {
  const date = parseDate(value);
  const day = weekdayIndex(date);
  return addDays(value, day === 0 ? -6 : 1 - day);
}

function weekdayIndex(date: Date): number {
  const weekday = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Tokyo',
    weekday: 'short',
  }).format(date);
  return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(weekday);
}

export function DeliveryScheduleView() {
  const today = currentDateString();
  const [customerId, setCustomerId] = useState('');
  const [weekStart, setWeekStart] = useState(() => mondayOf(today));
  const [selectedSchedule, setSelectedSchedule] = useState<DeliverySchedule | null>(null);
  const customers = useQuery({ queryKey: ['customers', 'delivery-schedule'], queryFn: getCustomers });
  useEffect(() => {
    if (!customerId && customers.data?.items[0]) setCustomerId(customers.data.items[0].id);
  }, [customerId, customers.data]);
  const days = useMemo(() => Array.from({ length: 6 }, (_, index) => addDays(weekStart, index)), [weekStart]);
  const weekEnd = days[5];
  const schedule = useQuery({
    queryKey: ['delivery-schedule', customerId, weekStart, weekEnd],
    queryFn: () => getDeliverySchedule(customerId, weekStart, weekEnd),
    enabled: Boolean(customerId),
  });
  const relatedOrders = useQuery({
    queryKey: [
      'delivery-schedule-orders',
      selectedSchedule?.customerId,
      selectedSchedule?.productId,
      selectedSchedule?.scheduledDate,
    ],
    queryFn: () => getSalesOrders({
      customerId: selectedSchedule!.customerId,
      productId: selectedSchedule!.productId,
      requestedDate: selectedSchedule!.scheduledDate,
      limit: 50,
    }),
    enabled: Boolean(selectedSchedule),
  });
  useEffect(() => {
    setSelectedSchedule(null);
  }, [customerId, weekStart]);
  const items = schedule.data?.items ?? [];
  const products = useMemo(() => {
    const map = new Map<string, { id: string; code: string; name: string; assignees: string[] }>();
    for (const item of items) {
      const current = map.get(item.productId) ?? { id: item.productId, code: item.productCode, name: item.productName, assignees: [] };
      if (item.assigneeName && !current.assignees.includes(item.assigneeName)) current.assignees.push(item.assigneeName);
      map.set(item.productId, current);
    }
    return [...map.values()].sort((a, b) => a.code.localeCompare(b.code));
  }, [items]);
  return (
    <section className="delivery-schedule">
      <div className="delivery-schedule-heading">
        <div>
          <h2>製品別 配送スケジュール</h2>
          <p>{formatRange(weekStart, weekEnd)}</p>
        </div>
        <div className="delivery-schedule-controls">
          <label>
            <span>顧客</span>
            <select value={customerId} onChange={(event) => setCustomerId(event.target.value)}>
              {(customers.data?.items ?? []).map((customer) => (
                <option key={customer.id} value={customer.id}>{customer.clinicName}</option>
              ))}
            </select>
          </label>
          <div className="delivery-week-nav">
            <button type="button" onClick={() => setWeekStart(addDays(weekStart, -7))}>← 前週</button>
            <button type="button" onClick={() => setWeekStart(mondayOf(today))}>今週</button>
            <button type="button" onClick={() => setWeekStart(addDays(weekStart, 7))}>次週 →</button>
          </div>
        </div>
      </div>

      {customers.isLoading || schedule.isLoading ? <LoadingState /> : null}
      {customers.error ? <ErrorAlert error={customers.error} /> : null}
      {schedule.error ? <ErrorAlert error={schedule.error} /> : null}
      {!schedule.isLoading && !schedule.error ? (
        <div className={`delivery-schedule-content${selectedSchedule ? ' has-order-panel' : ''}`}>
          <div className="delivery-schedule-grid-wrap">
            <table className="delivery-schedule-grid">
              <thead><tr><th>製品名</th>{days.map((day) => <DayHeader key={day} day={day} today={today} />)}</tr></thead>
              <tbody>
                {products.map((product) => (
                  <tr key={product.id}>
                    <th><strong>{product.name}</strong><small>{product.code}・{product.assignees.join('、') || '担当未定'}</small></th>
                    {days.map((day) => {
                      const cells = items.filter((item) => item.productId === product.id && item.scheduledDate === day);
                      return <td key={day}>{cells.length ? cells.map((item) => (
                        <ScheduleCard
                          key={item.id}
                          item={item}
                          selected={selectedSchedule?.id === item.id}
                          onSelect={setSelectedSchedule}
                        />
                      )) : <span className="delivery-none">—<small>配送なし</small></span>}</td>;
                    })}
                  </tr>
                ))}
                {products.length === 0 ? <tr><td className="delivery-schedule-empty" colSpan={7}>この週の配送予定はありません</td></tr> : null}
              </tbody>
            </table>
          </div>
          {selectedSchedule ? (
            <ScheduleOrderPanel
              schedule={selectedSchedule}
              loading={relatedOrders.isLoading}
              error={relatedOrders.error}
              orders={relatedOrders.data?.items ?? []}
              onClose={() => setSelectedSchedule(null)}
            />
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

function DayHeader({ day, today }: { day: string; today: string }) {
  const date = parseDate(day);
  const weekday = weekdayIndex(date);
  return <th><strong>{WEEKDAYS[weekday]}</strong><small>{Number(day.slice(5, 7))}/{Number(day.slice(8, 10))}</small>{day === today ? <em>本日</em> : null}</th>;
}

function ScheduleCard({ item, selected, onSelect }: { item: DeliverySchedule; selected: boolean; onSelect: (item: DeliverySchedule) => void }) {
  return <button type="button" className={`delivery-schedule-card ${item.deliveryWindow} ${item.status}${selected ? ' selected' : ''}`} aria-pressed={selected} onClick={() => onSelect(item)}><strong>{item.startTime}–{item.endTime}</strong><span>{item.deliveryWindow === 'am' ? '午前便' : '午後便'}・{item.quantity}点</span><em>{STATUS_LABEL[item.status]}</em></button>;
}

function ScheduleOrderPanel({ schedule, loading, error, orders, onClose }: {
  schedule: DeliverySchedule;
  loading: boolean;
  error: unknown;
  orders: Awaited<ReturnType<typeof getSalesOrders>>['items'];
  onClose: () => void;
}) {
  return (
    <aside className="delivery-order-panel" aria-label="選択した配送予定の受注">
      <div className="delivery-order-panel-header">
        <div><span>選択中の配送予定</span><h3>{schedule.productName}</h3></div>
        <button type="button" onClick={onClose} aria-label="受注表示を閉じる">×</button>
      </div>
      <dl className="delivery-order-schedule-summary">
        <div><dt>配送日時</dt><dd>{formatDate(schedule.scheduledDate)} {schedule.startTime}–{schedule.endTime}</dd></div>
        <div><dt>便</dt><dd>{schedule.deliveryWindow === 'am' ? '午前便' : '午後便'}</dd></div>
        <div><dt>数量</dt><dd>{schedule.quantity.toLocaleString('ja-JP')}点</dd></div>
        <div><dt>担当</dt><dd>{schedule.assigneeName ?? '未定'}</dd></div>
      </dl>
      <h4>この日時の受注</h4>
      {loading ? <LoadingState /> : null}
      {error ? <ErrorAlert error={error} /> : null}
      {!loading && !error && orders.length === 0 ? <p className="delivery-order-empty">同じ顧客・製品・希望納期の受注はありません。</p> : null}
      <div className="delivery-order-list">
        {orders.map((order) => (
          <article key={order.id} className="delivery-order-card">
            <div><strong>{order.orderNo}</strong><span>{order.status}</span></div>
            <dl>
              <div><dt>受注日</dt><dd>{formatDate(order.orderDate)}</dd></div>
              <div><dt>希望納期</dt><dd>{formatDate(order.requestedDate)}</dd></div>
              <div><dt>数量</dt><dd>{order.quantity.toLocaleString('ja-JP')}</dd></div>
              <div><dt>金額</dt><dd>{formatCurrency(order.totalAmount, order.currency)}</dd></div>
            </dl>
            <Link className="btn btn-secondary btn-sm" to={`/orders/${order.id}`}>受注明細を開く</Link>
          </article>
        ))}
      </div>
    </aside>
  );
}

function formatRange(from: string, to: string): string {
  return `${from.replaceAll('-', '/')}（月）〜 ${to.replaceAll('-', '/')}（土）`;
}
