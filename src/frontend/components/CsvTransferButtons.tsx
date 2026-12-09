import { useRef, useState } from 'react';
import { parseCsv, type CsvRow } from '../lib/csv';

export function CsvTransferButtons({ onExport, onImport, onMessage, disabled=false }: {
  onExport:()=>void|Promise<void>; onImport:(rows:CsvRow[])=>void|Promise<void>;
  onMessage:(message:string,error?:unknown)=>void; disabled?:boolean;
}) {
  const input=useRef<HTMLInputElement>(null);const[busy,setBusy]=useState(false);
  const runExport=async()=>{setBusy(true);try{await onExport();onMessage('CSVを出力しました')}catch(error){onMessage('',error)}finally{setBusy(false)}};
  const read=async(file?:File)=>{if(!file)return;setBusy(true);try{const rows=parseCsv(await file.text());await onImport(rows);onMessage(`${rows.length}行のCSVを登録しました`)}catch(error){onMessage('',error)}finally{setBusy(false);if(input.current)input.current.value=''}};
  return <div className="inline csv-transfer"><input ref={input} hidden type="file" accept=".csv,text/csv" onChange={e=>void read(e.target.files?.[0])}/><button type="button" className="btn btn-secondary btn-sm" disabled={disabled||busy} onClick={()=>input.current?.click()}>{busy?'処理中…':'CSVインポート'}</button><button type="button" className="btn btn-secondary btn-sm" disabled={disabled||busy} onClick={()=>void runExport()}>CSVエクスポート</button></div>;
}
