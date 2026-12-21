import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ErrorAlert, LoadingState, SuccessAlert } from '../components/elements/StateViews';
import { CsvTransferButtons } from '../components/CsvTransferButtons';
import { KpiCards } from '../features/salesOrders/components/KpiCards';
import {
  OrderFilterControl,
  type OrderFilters,
} from '../features/salesOrders/components/OrderFilterControl';
import { SearchInput } from '../features/salesOrders/components/SearchInput';
import { SalesOrdersTable } from '../features/salesOrders/components/SalesOrdersTable';
import { OrderDetailPage } from './OrderDetailPage';
import { createSalesOrder, getDashboardKpis, getSalesOrderDetail, getSalesOrders } from '../features/salesOrders/api/salesOrdersApi';
import { currentDateString, formatDateWithWeekday } from '../lib/format';
import { downloadCsv, required, type CsvRow } from '../lib/csv';

const PAGE_SIZE = 50;
const ORDER_CSV_HEADERS = ['インポートキー','受付番号','顧客ID','配送先ID','顧客希望','受注備考','営業担当','受注方法','取引区分','請求備考','製品ID','数量','注文単位','本数','製品備考'] as const;
const ORDER_CSV_ALIASES: Record<string,string> = {
  インポートキー:'import_key',受付番号:'reception_no',顧客ID:'customer_id',配送先ID:'ship_to_id',
  顧客希望:'customer_request_note',受注備考:'note',営業担当:'sales_rep',受注方法:'order_channel',
  取引区分:'deal_type',請求備考:'billing_note',製品ID:'product_id',数量:'quantity',注文単位:'order_unit',
  本数:'piece_qty',製品備考:'product_note',
};
const EMPTY_FILTERS: OrderFilters = {
  customerId: '',
  status: '',
  orderDateFrom: '',
  orderDateTo: '',
  purchaseOrderDate: '',
  arrivalDate: '',
  receivedDate: '',
};

export function OrdersListPage() {
  const queryClient = useQueryClient();
  const [filterInputs, setFilterInputs] = useState<OrderFilters>(EMPTY_FILTERS);
  const [filters, setFilters] = useState<OrderFilters>(EMPTY_FILTERS);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [offset, setOffset] = useState(0);
  const [transferMessage,setTransferMessage]=useState('');
  const [transferError,setTransferError]=useState<unknown>(null);
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);

  useEffect(() => {
    if (!selectedOrderId) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setSelectedOrderId(null);
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [selectedOrderId]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setFilters({ ...filterInputs });
      setOffset(0);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [filterInputs]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSearch(searchInput.trim());
      setOffset(0);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const kpiQuery = useQuery({ queryKey: ['dashboard-kpis'], queryFn: getDashboardKpis });
  const ordersQuery = useQuery({
    queryKey: ['sales-orders', filters, search, offset],
    queryFn: () =>
      getSalesOrders({
        ...filters,
        search: search || undefined,
        limit: PAGE_SIZE,
        offset,
      }),
  });

  const total = ordersQuery.data?.total ?? 0;
  const items = ordersQuery.data?.items ?? [];
  const page = Math.floor(offset / PAGE_SIZE) + 1;
  const totalPages = Math.max(Math.ceil(total / PAGE_SIZE), 1);
  const kpis = kpiQuery.data ?? {
    todayOrdersCount: 0,
    pendingOrdersCount: 0,
    inTransitOrdersCount: 0,
    unpaidInvoicesCount: 0,
    currentMonthOrdersCount: 0,
    totalOrdersCount: total,
    statusCounts: {},
    businessDate: currentDateString(),
  };

  const exportCsv = async () => {
    const exportItems=(await getSalesOrders({...filters,search:search||undefined,limit:200,offset:0})).items;
    const details=await Promise.all(exportItems.map(item=>getSalesOrderDetail(item.id)));
    const rows=details.flatMap(({order,notes})=>order.lines.map(line=>({import_key:order.orderNo,reception_no:order.receptionNo??order.receptionNo??'',customer_id:order.customerId,ship_to_id:order.shipToId,customer_request_note:notes.find((note)=>!note.content.startsWith('[移行]'))?.content??'',note:order.note??'',sales_rep:order.salesRep??'',order_channel:order.orderChannel??'',deal_type:order.dealType??'',billing_note:order.billingNote??'',product_id:line.productId,quantity:line.quantity,order_unit:line.orderUnit??'',piece_qty:line.pieceQty??'',product_note:line.productNote??''})));
    const localizedRows=rows.map(row=>Object.fromEntries(Object.entries(ORDER_CSV_ALIASES).map(([label,key])=>[label,row[key as keyof typeof row]??''])));
    downloadCsv(`sales-orders-${currentDateString()}.csv`,[...ORDER_CSV_HEADERS],localizedRows);
  };
  const importCsv=async(sourceRows:CsvRow[])=>{
    const rows=sourceRows.map(source=>{
      const normalized={...source};
      for(const[label,key]of Object.entries(ORDER_CSV_ALIASES)){
        if(normalized[key]===undefined&&source[label]!==undefined) normalized[key]=source[label];
      }
      return normalized;
    });
    const groups=new Map<string,CsvRow[]>();
    rows.forEach((row,index)=>{const key=required(row,'import_key',index+2);if(row.requested_date!==undefined)throw new Error(`${index+2}行目: requested_date列は廃止されました。customer_request_note列を使用してください。`);groups.set(key,[...(groups.get(key)??[]),row])});
    for(const groupRows of groups.values()){const first=groupRows[0];await createSalesOrder({customerId:required(first,'customer_id',2),shipToId:required(first,'ship_to_id',2),customerRequestNote:first.customer_request_note||undefined,note:first.note||undefined,salesRep:first.sales_rep||null,orderChannel:first.order_channel||null,dealType:first.deal_type||null,billingNote:first.billing_note||null,lines:groupRows.map((row,index)=>({productId:required(row,'product_id',index+2),quantity:Number(required(row,'quantity',index+2)),orderUnit:row.order_unit||null,pieceQty:row.piece_qty?Number(row.piece_qty):null,productNote:row.product_note||null}))})}
    await queryClient.invalidateQueries({queryKey:['sales-orders']});
    await queryClient.invalidateQueries({queryKey:['dashboard-kpis']});
  };

  return (
    <div>
      <main className="page orders-page orders-list-pane">
      <div className="orders-page-header">
        <div>
          <h1 className="orders-title">受注管理 一覧</h1>
          <p className="orders-description">
            受注から発注・輸入・出荷・入金までの進み具合を確認します（サンプルデータ）　表示日：
            {formatDateWithWeekday(kpis.businessDate)}
          </p>
        </div>
        <KpiCards kpis={kpis} />
      </div>

      {kpiQuery.isError ? <ErrorAlert error={kpiQuery.error} /> : null}
      {transferMessage?<SuccessAlert message={transferMessage} onDismiss={()=>setTransferMessage('')}/>:null}{transferError?<ErrorAlert error={transferError}/>:null}

      <section className="orders-panel">
        <div className="orders-toolbar">
          <OrderFilterControl
            values={filterInputs}
            onChange={(field, value) => {
              setFilterInputs((current) => ({ ...current, [field]: value }));
            }}
            onClear={() => {
              setFilterInputs(EMPTY_FILTERS);
              setFilters(EMPTY_FILTERS);
              setOffset(0);
            }}
          />
          <div className="orders-tools">
            <div className="list-filter-field orders-keyword-filter">
              <span>キーワード検索</span>
              <SearchInput value={searchInput} onChange={setSearchInput} />
            </div>
            <div className="orders-tool-actions">
              <CsvTransferButtons onExport={exportCsv} onImport={importCsv} onMessage={(message,error)=>{setTransferMessage(message);setTransferError(error??null)}}/>
              <Link to="/orders/new" className="btn btn-primary btn-sm">
                ＋ 新規受注
              </Link>
            </div>
          </div>
        </div>

        {ordersQuery.isLoading ? <LoadingState /> : null}
        {ordersQuery.isError ? (
          <div className="orders-error">
            <ErrorAlert error={ordersQuery.error} />
          </div>
        ) : null}
        {ordersQuery.data ? <SalesOrdersTable items={items} onOpen={setSelectedOrderId} /> : null}

        <div className="orders-footer">
          <span>
            {items.length}件を表示中（全{total}件）
          </span>
          <div className="pager">
            <button
              type="button"
              disabled={offset === 0}
              onClick={() => setOffset(Math.max(offset - PAGE_SIZE, 0))}
            >
              前へ
            </button>
            <span>｜</span>
            <span>
              {page} / {totalPages}
            </span>
            <span>｜</span>
            <button
              type="button"
              disabled={offset + PAGE_SIZE >= total}
              onClick={() => setOffset(offset + PAGE_SIZE)}
            >
              次へ
            </button>
          </div>
        </div>
      </section>
      </main>
      {selectedOrderId ? (
        <div
          className="order-detail-drawer-overlay"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setSelectedOrderId(null);
          }}
        >
          <aside className="order-detail-drawer" role="dialog" aria-modal="true" aria-label="受注明細">
            <OrderDetailPage
              orderId={selectedOrderId}
              embedded
              onClose={() => setSelectedOrderId(null)}
            />
          </aside>
        </div>
      ) : null}
    </div>
  );
}
