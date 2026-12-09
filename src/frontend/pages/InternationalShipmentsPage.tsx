import { useMutation,useQuery,useQueryClient } from '@tanstack/react-query';
import { PageHeader } from '../components/elements/PageHeader';
import { ErrorAlert,LoadingState,SuccessAlert } from '../components/elements/StateViews';
import { CsvTransferButtons } from '../components/CsvTransferButtons';
import { ShipmentsTable } from '../features/shipments/components/ShipmentsTable';
import { DeliveryScheduleView } from '../features/shipments/components/DeliveryScheduleView';
import { createDirectShipment,createInternationalShipment,getShipment,getShipments,markShipmentDelivered,updateShipment } from '../features/shipments/api/shipmentsApi';
import { useEffect,useState } from 'react';
import { downloadCsv, required, type CsvRow } from '../lib/csv';
import type { ShipmentSummary,UpdateShipmentPayload } from '../types/api';

const EMPTY_EDIT:UpdateShipmentPayload={carrier:'',blAwbNo:'',carrierBookedDate:'',etd:'',shippedDate:'',scheduledDeliveryDate:'',note:''};

export function InternationalShipmentsPage(){
  const client=useQueryClient();const [message,setMessage]=useState('');const[transferError,setTransferError]=useState<unknown>(null);
  const[view,setView]=useState<'list'|'schedule'>('list');
  const[editing,setEditing]=useState<ShipmentSummary|null>(null);const[editForm,setEditForm]=useState<UpdateShipmentPayload>(EMPTY_EDIT);
  const international=useQuery({queryKey:['shipments','international'],queryFn:()=>getShipments({direction:'international',limit:100})});
  const direct=useQuery({queryKey:['shipments','direct'],queryFn:()=>getShipments({direction:'direct',limit:100})});
  const editDetail=useQuery({queryKey:['shipment',editing?.id],queryFn:()=>getShipment(editing!.id),enabled:Boolean(editing)});
  useEffect(()=>{const shipment=editDetail.data;if(!shipment)return;setEditForm({carrier:shipment.carrier??'',blAwbNo:shipment.blAwbNo??'',carrierBookedDate:shipment.carrierBookedDate??'',etd:shipment.etd??'',shippedDate:shipment.shippedDate??'',scheduledDeliveryDate:shipment.scheduledDeliveryDate??'',note:shipment.note??''})},[editDetail.data]);
  const deliver=useMutation({mutationFn:({id,date}:{id:string;date:string})=>markShipmentDelivered(id,date),onSuccess:async()=>{setMessage('納品日を登録しました');await client.invalidateQueries({queryKey:['shipments']})}});
  const update=useMutation({mutationFn:()=>updateShipment(editing!.id,editForm),onSuccess:async()=>{setMessage('配送情報を更新しました');setEditing(null);await client.invalidateQueries({queryKey:['shipments']})}});
  const items=[...(international.data?.items??[]),...(direct.data?.items??[])].sort((a,b)=>(b.shippedDate??'').localeCompare(a.shippedDate??''));
  const error=international.error??direct.error??deliver.error??update.error??transferError;
  const exportCsv=async()=>{const [allInternational,allDirect]=await Promise.all([getShipments({direction:'international',limit:200,offset:0}),getShipments({direction:'direct',limit:200,offset:0})]);const exportItems=[...allInternational.items,...allDirect.items];const details=await Promise.all(exportItems.map(item=>getShipment(item.id)));downloadCsv(`shipments-${new Date().toISOString().slice(0,10)}.csv`,['direction','purchase_order_id','sales_order_id','carrier','bl_awb_no','shipped_date','transport_mode','etd','eta','carrier_booked_date','scheduled_delivery_date','note'],details.map(s=>({direction:s.direction,purchase_order_id:s.purchaseOrderId??'',sales_order_id:s.salesOrderId??'',carrier:s.carrier??'',bl_awb_no:s.blAwbNo??'',shipped_date:s.shippedDate??'',transport_mode:s.transportMode??'',etd:s.etd??'',eta:s.eta??'',carrier_booked_date:s.carrierBookedDate??'',scheduled_delivery_date:s.scheduledDeliveryDate??'',note:s.note??''})))};
  const importCsv=async(rows:CsvRow[])=>{for(let index=0;index<rows.length;index+=1){const row=rows[index];if(row.direction==='direct')await createDirectShipment({purchaseOrderId:required(row,'purchase_order_id',index+2),salesOrderId:required(row,'sales_order_id',index+2),carrier:required(row,'carrier',index+2),blAwbNo:row.bl_awb_no||undefined,carrierBookedDate:row.carrier_booked_date||undefined,etd:row.etd||undefined,shippedDate:row.shipped_date||undefined,scheduledDeliveryDate:row.scheduled_delivery_date||undefined,note:row.note||undefined});else await createInternationalShipment({purchaseOrderId:required(row,'purchase_order_id',index+2),carrier:required(row,'carrier',index+2),blAwbNo:required(row,'bl_awb_no',index+2),shippedDate:required(row,'shipped_date',index+2),transportMode:row.transport_mode||undefined,etd:row.etd||undefined,eta:row.eta||undefined})}await client.invalidateQueries({queryKey:['shipments']})};
  return <main className="page"><PageHeader eyebrow="INTERNATIONAL DELIVERY" title="配送" description="国際郵送とクリニック直送の配送状況を確認します。" showDate={false} actions={<CsvTransferButtons onExport={exportCsv} onImport={importCsv} onMessage={(next,caught)=>{setMessage(next);setTransferError(caught??null)}}/>}/>
    {message?<SuccessAlert message={message} onDismiss={()=>setMessage('')}/>:null}{error?<ErrorAlert error={error}/>:null}
    <div className="shipments-view-tabs" role="tablist" aria-label="配送表示"><button type="button" role="tab" aria-selected={view==='list'} className={view==='list'?'active':''} onClick={()=>setView('list')}>リスト</button><button type="button" role="tab" aria-selected={view==='schedule'} className={view==='schedule'?'active':''} onClick={()=>setView('schedule')}>配送スケジュール</button></div>
    {view==='list'?<section className="card"><div className="card-header"><div><h2 className="card-title">郵送（国際）一覧</h2><p className="card-subtitle">国際輸送・国際宅配の発送、追跡、納品状況です</p></div></div>
      {international.isLoading||direct.isLoading?<LoadingState/>:<ShipmentsTable items={items} delivering={deliver.isPending} onDeliver={(id,date)=>deliver.mutate({id,date})} onEdit={setEditing} showDirection={false}/>}</section>
      :<DeliveryScheduleView/>}
    {editing?<div className="app-modal-backdrop" role="presentation" onMouseDown={event=>{if(event.target===event.currentTarget)setEditing(null)}}><section className="app-modal app-modal-wide shipment-edit-drawer" role="dialog" aria-modal="true" aria-labelledby="shipment-edit-title">
      <header className="shipment-edit-header"><h2 id="shipment-edit-title">{editing.shipmentNo} の配送情報編集</h2><button type="button" className="shipment-edit-close" onClick={()=>setEditing(null)} aria-label="配送情報の編集を閉じる">×</button></header>
      <div className="shipment-edit-body">
        {editDetail.isLoading?<LoadingState/>:<section className="shipment-edit-section"><div className="shipment-edit-section-title"><h3>配送・追跡情報</h3><p>配送業者、発送日、配達予定日を入力してください。</p></div><div className="form-grid shipment-edit-grid">
          <div className="field"><label htmlFor="shipment-carrier">配送業者</label><input id="shipment-carrier" value={editForm.carrier??''} onChange={e=>setEditForm({...editForm,carrier:e.target.value})} placeholder="例：DHL"/></div>
          <div className="field"><label htmlFor="shipment-awb">追跡番号 / AWB</label><input id="shipment-awb" value={editForm.blAwbNo??''} onChange={e=>setEditForm({...editForm,blAwbNo:e.target.value})} placeholder="追跡番号を入力"/></div>
          <div className="field"><label htmlFor="shipment-booked-date">輸送業者予約日</label><input id="shipment-booked-date" type="date" value={editForm.carrierBookedDate??''} onChange={e=>setEditForm({...editForm,carrierBookedDate:e.target.value||null})}/></div>
          <div className="field"><label htmlFor="shipment-etd">発送予定日</label><input id="shipment-etd" type="date" value={editForm.etd??''} onChange={e=>setEditForm({...editForm,etd:e.target.value||null})}/></div>
          <div className="field"><label htmlFor="shipment-shipped-date">発送日</label><input id="shipment-shipped-date" type="date" value={editForm.shippedDate??''} onChange={e=>setEditForm({...editForm,shippedDate:e.target.value||null})}/></div>
          <div className="field"><label htmlFor="shipment-delivery-date">配達予定日</label><input id="shipment-delivery-date" type="date" value={editForm.scheduledDeliveryDate??''} onChange={e=>setEditForm({...editForm,scheduledDeliveryDate:e.target.value||null})}/></div>
          <div className="field span-2"><label htmlFor="shipment-note">備考</label><textarea id="shipment-note" value={editForm.note??''} onChange={e=>setEditForm({...editForm,note:e.target.value})} placeholder="配送に関する連絡事項を入力"/></div>
        </div></section>}
        {editDetail.error?<ErrorAlert error={editDetail.error}/>:null}
      </div>
      <footer className="shipment-edit-footer"><button type="button" className="btn btn-secondary" onClick={()=>setEditing(null)}>キャンセル</button><button type="button" className="btn btn-primary" disabled={editDetail.isLoading||update.isPending} onClick={()=>update.mutate()}>{update.isPending?'更新中…':'変更を保存'}</button></footer>
    </section></div>:null}
  </main>;
}
