import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { ErrorAlert } from '../../../components/elements/StateViews';
import { OptionSelect } from '../../../components/elements/OptionSelect';
import { StatusPill } from '../../../components/elements/StatusPill';
import { formatDate, formatNumber, todayInputValue } from '../../../lib/format';
import type { PurchaseOrder, SalesOrder, Shipment } from '../../../types/api';
import { getAvailableLots } from '../../warehouse/api/warehouseApi';
import {
  correctShipmentDeliveredDate,
  createDirectShipment,
  createDomesticShipment,
  createInternationalShipment,
  markShipmentDelivered,
  updateShipment,
} from '../api/shipmentsApi';

type CreateMode = 'domestic' | 'international' | 'direct';

export function OrderShipmentsPanel({
  order,
  purchaseOrders,
  shipments,
}: {
  order: SalesOrder;
  purchaseOrders: PurchaseOrder[];
  shipments: Shipment[];
}) {
  const queryClient = useQueryClient();
  const lotsQuery = useQuery({ queryKey: ['available-lots'], queryFn: () => getAvailableLots() });
  const [mode, setMode] = useState<CreateMode | null>(null);
  const [poId, setPoId] = useState('');
  const [carrier, setCarrier] = useState<string | null>(null);
  const [trackingNo, setTrackingNo] = useState('');
  const [shippedDate, setShippedDate] = useState(todayInputValue());
  const [scheduledDeliveryDate, setScheduledDeliveryDate] = useState('');
  const [lineId, setLineId] = useState('');
  const [lotId, setLotId] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [editing, setEditing] = useState<Shipment | null>(null);
  const [error, setError] = useState<unknown>(null);

  const selectedLine = order.lines.find((line) => line.id === lineId);
  const availableLots = useMemo(
    () => (lotsQuery.data?.items ?? []).filter((lot) => !selectedLine || lot.productId === selectedLine.productId),
    [lotsQuery.data, selectedLine],
  );

  const invalidate = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['sales-order-detail', order.id] }),
      queryClient.invalidateQueries({ queryKey: ['sales-orders'] }),
      queryClient.invalidateQueries({ queryKey: ['shipments'] }),
      queryClient.invalidateQueries({ queryKey: ['purchase-orders'] }),
      queryClient.invalidateQueries({ queryKey: ['available-lots'] }),
    ]);
  };

  const createMutation = useMutation({
    mutationFn: async () => {
      if (!mode || !carrier) throw new Error('輸送種別と配送業者を入力してください');
      if (mode === 'domestic') {
        if (!trackingNo || !lineId || !lotId) throw new Error('追跡番号、受注明細、ロットは必須です');
        return (await createDomesticShipment({
          salesOrderId: order.id,
          carrier,
          trackingNo,
          shippedDate,
          lines: [{ salesOrderLineId: lineId, lotId, quantity }],
        })).shipment;
      }
      if (!poId) throw new Error('発注を選択してください');
      if (mode === 'international') {
        if (!trackingNo || !shippedDate) throw new Error('AWB/BL番号と発送日は必須です');
        return createInternationalShipment({ purchaseOrderId: poId, carrier, blAwbNo: trackingNo, shippedDate });
      }
      return createDirectShipment({
        purchaseOrderId: poId,
        salesOrderId: order.id,
        carrier,
        blAwbNo: trackingNo || undefined,
        shippedDate: shippedDate || undefined,
        scheduledDeliveryDate: scheduledDeliveryDate || undefined,
      });
    },
    onSuccess: async () => { setMode(null); setError(null); await invalidate(); },
    onError: setError,
  });

  const updateMutation = useMutation({
    mutationFn: (shipment: Shipment) => updateShipment(shipment.id, {
      carrier: shipment.carrier,
      blAwbNo: shipment.blAwbNo,
      trackingNo: shipment.trackingNo,
      carrierBookedDate: shipment.carrierBookedDate,
      etd: shipment.etd,
      shippedDate: shipment.shippedDate,
      scheduledDeliveryDate: shipment.scheduledDeliveryDate,
      note: shipment.note,
    }),
    onSuccess: async () => { setEditing(null); setError(null); await invalidate(); },
    onError: setError,
  });

  const deliveredMutation = useMutation({
    mutationFn: ({ shipment, date, reason }: { shipment: Shipment; date: string; reason?: string }) =>
      shipment.deliveredDate
        ? correctShipmentDeliveredDate(shipment.id, date, reason ?? '')
        : markShipmentDelivered(shipment.id, date),
    onSuccess: invalidate,
    onError: setError,
  });

  const startMode = (nextMode: CreateMode) => {
    setMode(nextMode);
    setPoId(purchaseOrders.find((po) => po.status !== '取消')?.id ?? '');
    setCarrier(null);
    setTrackingNo('');
    setShippedDate(todayInputValue());
    setScheduledDeliveryDate('');
    setLineId('');
    setLotId('');
    setQuantity(1);
    setError(null);
  };

  const deliveryAction = (shipment: Shipment) => {
    const date = window.prompt(shipment.deliveredDate ? '訂正後の納品日（YYYY-MM-DD）' : '納品日（YYYY-MM-DD）', shipment.deliveredDate ?? todayInputValue());
    if (!date) return;
    const reason = shipment.deliveredDate ? window.prompt('納品日の訂正理由を入力してください') : undefined;
    if (shipment.deliveredDate && !reason?.trim()) return;
    deliveredMutation.mutate({ shipment, date, reason: reason?.trim() });
  };

  return <section className="card">
    <div className="card-header">
      <div><h2 className="card-title">輸送・配送・納品</h2><p className="card-subtitle">受注明細から新規作成、変更、配達完了を行えます</p></div>
      <div className="btn-row">
        {purchaseOrders.length > 0 ? <button type="button" className="btn btn-primary btn-sm" onClick={() => startMode('international')}>＋ 国際輸送</button> : null}
        <Link className="btn btn-secondary btn-sm" to={`/shipments?orderId=${order.id}`}>配送管理を開く ↗</Link>
      </div>
    </div>
    {error ? <div className="card-pad"><ErrorAlert error={error} /></div> : null}
    {mode ? <div className="card-pad" style={{ background: '#f8fafc' }}>
      <h3 className="section-title">{mode === 'domestic' ? '国内配送を作成' : mode === 'international' ? '国際輸送を作成' : '直送を作成'}</h3>
      <div className="form-grid three">
        {mode !== 'domestic' ? <div className="field span-2"><label>発注 *</label><select value={poId} onChange={(event) => setPoId(event.target.value)}><option value="">選択してください</option>{purchaseOrders.filter((po) => po.status !== '取消').map((po) => <option key={po.id} value={po.id}>{po.poNo}：{po.supplierName}</option>)}</select></div> : null}
        <div className="field"><label>配送業者 *</label><OptionSelect listKey="carrier" value={carrier} onChange={setCarrier} emptyLabel="選択してください" /></div>
        <div className="field"><label>{mode === 'domestic' ? '追跡番号' : 'AWB/BL番号'}</label><input value={trackingNo} onChange={(event) => setTrackingNo(event.target.value)} /></div>
        <div className="field"><label>発送日</label><input type="date" value={shippedDate} onChange={(event) => setShippedDate(event.target.value)} /></div>
        {mode === 'direct' ? <div className="field"><label>配達予定日</label><input type="date" value={scheduledDeliveryDate} onChange={(event) => setScheduledDeliveryDate(event.target.value)} /></div> : null}
        {mode === 'domestic' ? <>
          <div className="field span-2"><label>受注明細 *</label><select value={lineId} onChange={(event) => { setLineId(event.target.value); setLotId(''); }}><option value="">選択してください</option>{order.lines.filter((line) => line.lineStatus !== '取消' && line.orderLineType === 'product').map((line) => <option key={line.id} value={line.id}>{line.productCode}：{line.productName}（未出荷 {line.quantity - line.shippedQuantity}）</option>)}</select></div>
          <div className="field"><label>ロット *</label><select value={lotId} onChange={(event) => setLotId(event.target.value)}><option value="">選択してください</option>{availableLots.map((lot) => <option key={lot.id} value={lot.id}>{lot.lotNo}（在庫 {lot.onHandQty}）</option>)}</select></div>
          <div className="field"><label>出荷数量 *</label><input type="number" min={1} value={quantity} onChange={(event) => setQuantity(Number(event.target.value))} /></div>
        </> : null}
      </div>
      <div className="btn-row" style={{ marginTop: 12, justifyContent: 'flex-end' }}><button type="button" className="btn btn-secondary btn-sm" onClick={() => setMode(null)}>キャンセル</button><button type="button" className="btn btn-primary btn-sm" disabled={createMutation.isPending} onClick={() => createMutation.mutate()}>{createMutation.isPending ? '作成中…' : '作成'}</button></div>
    </div> : null}
    {editing ? <div className="card-pad" style={{ background: '#f8fafc' }}>
      <h3 className="section-title">配送 {editing.shipmentNo} を変更</h3>
      <div className="form-grid three">
        <div className="field"><label>配送業者</label><input value={editing.carrier ?? ''} onChange={(event) => setEditing({ ...editing, carrier: event.target.value || null })} /></div>
        <div className="field"><label>追跡番号 / AWB</label><input value={editing.trackingNo ?? editing.blAwbNo ?? ''} onChange={(event) => setEditing({ ...editing, trackingNo: event.target.value || null, blAwbNo: event.target.value || null })} /></div>
        <div className="field"><label>発送日</label><input type="date" value={editing.shippedDate ?? ''} onChange={(event) => setEditing({ ...editing, shippedDate: event.target.value || null })} /></div>
        <div className="field"><label>発送予定日</label><input type="date" value={editing.etd ?? ''} onChange={(event) => setEditing({ ...editing, etd: event.target.value || null })} /></div>
        <div className="field"><label>配達予定日</label><input type="date" value={editing.scheduledDeliveryDate ?? ''} onChange={(event) => setEditing({ ...editing, scheduledDeliveryDate: event.target.value || null })} /></div>
        <div className="field span-2"><label>備考</label><input value={editing.note ?? ''} onChange={(event) => setEditing({ ...editing, note: event.target.value || null })} /></div>
      </div>
      <div className="btn-row" style={{ marginTop: 12, justifyContent: 'flex-end' }}><button type="button" className="btn btn-secondary btn-sm" onClick={() => setEditing(null)}>キャンセル</button><button type="button" className="btn btn-primary btn-sm" onClick={() => updateMutation.mutate(editing)}>保存</button></div>
    </div> : null}
    {shipments.length === 0 ? <div className="empty-state">輸送・配送はまだありません</div> : <div className="table-wrap"><table className="data-table"><thead><tr><th>配送番号</th><th>区分</th><th>配送業者</th><th>追跡番号 / AWB</th><th>発送日</th><th>配達予定日</th><th>納品日</th><th>状態</th><th className="align-right">数量</th><th>操作</th></tr></thead><tbody>{shipments.map((shipment) => <tr key={shipment.id}><td className="mono">{shipment.shipmentNo}</td><td>{shipment.direction === 'domestic' ? '国内配送' : shipment.direction === 'international' ? '国際輸送' : '直送'}</td><td>{shipment.carrier ?? '—'}</td><td>{shipment.trackingNo ?? shipment.blAwbNo ?? '—'}</td><td>{formatDate(shipment.shippedDate)}</td><td>{formatDate(shipment.scheduledDeliveryDate ?? shipment.eta)}</td><td>{formatDate(shipment.deliveredDate)}</td><td><StatusPill status={shipment.status} /></td><td className="align-right">{formatNumber(shipment.lines.reduce((sum, line) => sum + line.quantity, 0))}</td><td className="nowrap"><button type="button" className="btn btn-secondary btn-sm" onClick={() => setEditing(structuredClone(shipment))}>変更</button> <button type="button" className="btn btn-primary btn-sm" onClick={() => deliveryAction(shipment)}>{shipment.deliveredDate ? '納品日訂正' : '配達完了'}</button></td></tr>)}</tbody></table></div>}
  </section>;
}
