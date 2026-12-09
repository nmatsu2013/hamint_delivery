import { useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { getCustomers } from '../../master/api/masterApi';
import { currentDateString } from '../../../lib/format';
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
  const todayItems = items.filter((item) => item.scheduledDate === today);
  const delivered = items.filter((item) => item.status === 'delivered').length;
  const delivering = items.filter((item) => item.status === 'delivering').length;
  const scheduled = items.filter((item) => item.status === 'scheduled').length;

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

      <div className="delivery-schedule-legend">
        <span><i className="am" />午前便</span><span><i className="pm" />午後便</span><span>— 配送なし</span>
      </div>
      <div className="delivery-schedule-kpis">
        <ScheduleKpi label="本日の配送製品" value={todayItems.length} />
        <ScheduleKpi label="配送済" value={delivered} tone="done" />
        <ScheduleKpi label="配送中" value={delivering} tone="active" />
        <ScheduleKpi label="これから（予定）" value={scheduled} />
      </div>

      {customers.isLoading || schedule.isLoading ? <LoadingState /> : null}
      {customers.error ? <ErrorAlert error={customers.error} /> : null}
      {schedule.error ? <ErrorAlert error={schedule.error} /> : null}
      {!schedule.isLoading && !schedule.error ? (
        <div className="delivery-schedule-grid-wrap">
          <table className="delivery-schedule-grid">
            <thead><tr><th>製品名</th>{days.map((day) => <DayHeader key={day} day={day} today={today} />)}</tr></thead>
            <tbody>
              {products.map((product) => (
                <tr key={product.id}>
                  <th><strong>{product.name}</strong><small>{product.code}・{product.assignees.join('、') || '担当未定'}</small></th>
                  {days.map((day) => {
                    const cells = items.filter((item) => item.productId === product.id && item.scheduledDate === day);
                    return <td key={day}>{cells.length ? cells.map((item) => <ScheduleCard key={item.id} item={item} />) : <span className="delivery-none">—<small>配送なし</small></span>}</td>;
                  })}
                </tr>
              ))}
              {products.length === 0 ? <tr><td className="delivery-schedule-empty" colSpan={7}>この週の配送予定はありません</td></tr> : null}
            </tbody>
          </table>
        </div>
      ) : null}
    </section>
  );
}

function DayHeader({ day, today }: { day: string; today: string }) {
  const date = parseDate(day);
  const weekday = weekdayIndex(date);
  return <th className={day === today ? 'today' : ''}><strong>{WEEKDAYS[weekday]}</strong><small>{Number(day.slice(5, 7))}/{Number(day.slice(8, 10))}</small>{day === today ? <em>本日</em> : null}</th>;
}

function ScheduleCard({ item }: { item: DeliverySchedule }) {
  return <div className={`delivery-schedule-card ${item.deliveryWindow} ${item.status}`}><strong>{item.startTime}–{item.endTime}</strong><span>{item.deliveryWindow === 'am' ? '午前便' : '午後便'}・{item.quantity}点</span><em>{STATUS_LABEL[item.status]}</em></div>;
}

function ScheduleKpi({ label, value, tone = '' }: { label: string; value: number; tone?: string }) {
  return <div className={`delivery-schedule-kpi ${tone}`}><span>{label}</span><strong>{value}<small>件</small></strong></div>;
}

function formatRange(from: string, to: string): string {
  return `${from.replaceAll('-', '/')}（月）〜 ${to.replaceAll('-', '/')}（土）`;
}
