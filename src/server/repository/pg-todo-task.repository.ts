import type { TodoProcess, TodoStatus, TodoTaskEntity, TodoTaskKind } from '../domain/entities/todo-task.entity.js';
import type { ITodoTaskRepository } from '../domain/repositories/todo-task.repository.interface.js';
import type { Queryable } from './database.js';

interface CandidateRow {
  dedupe_key: string;
  rule_code: string;
  process: TodoProcess;
  title: string;
  detail: string | null;
  due_date: string;
  due_time: string;
  sales_order_id: string | null;
  purchase_order_id: string | null;
  import_application_id: string | null;
  shipment_id: string | null;
  customer_id: string | null;
  customer_name: string | null;
  order_no: string | null;
  product_summary: string | null;
  requested_date: string | null;
}

interface TaskRow extends CandidateRow {
  id: string;
  task_kind: TodoTaskKind;
  message_sender: string | null;
  message_recipient: string | null;
  status: TodoStatus;
  completion_kind: 'manual' | 'auto' | null;
  completed_at: string | null;
}

const PRODUCT_SUMMARY = `(select string_agg(x.product_name || ' ×' || x.quantity::text, '、' order by x.product_name)
  from (select p.product_name, sum(sol2.quantity)::int as quantity
        from sales_order_lines sol2 join products p on p.id=sol2.product_id
        where sol2.sales_order_id=so.id and sol2.is_active
        group by p.product_name) x)`;

export class PgTodoTaskRepository implements ITodoTaskRepository {
  constructor(private readonly db: Queryable) {}

  async sync(businessDate: string, reopenCompleted = false): Promise<void> {
    const candidates = await this.db.query<CandidateRow>(`
      select 'purchase_required:so:'||so.id as dedupe_key, 'purchase_required' as rule_code,
        'purchase'::text as process, '受注済み・未発注：メーカーへ発注し、クリニックへ納期を連絡' as title,
        '納期予定日もしくは発注日を過ぎても発注が作成されていません。' as detail,
        coalesce(po_due.confirmed_ship_date, po_due.scheduled_ship_date, so.order_date) as due_date,
        '10:00'::time as due_time,
        so.id as sales_order_id, null::uuid as purchase_order_id, null::uuid as import_application_id,
        null::uuid as shipment_id, so.customer_id, c.clinic_name as customer_name, so.order_no,
        ${PRODUCT_SUMMARY} as product_summary,
        coalesce(po_due.confirmed_ship_date, po_due.scheduled_ship_date) as requested_date
      from sales_orders so join customers c on c.id=so.customer_id
      left join lateral (
        select po.confirmed_ship_date, po.scheduled_ship_date
        from purchase_orders po
        join purchase_order_lines pol on pol.purchase_order_id=po.id and pol.is_active
        join sales_order_lines sol_due on sol_due.id=pol.sales_order_line_id and sol_due.is_active
        where sol_due.sales_order_id=so.id and po.is_active
        order by po.created_at desc limit 1
      ) po_due on true
      where so.is_active and so.status<>'取消'
        and exists (select 1 from sales_order_lines sol where sol.sales_order_id=so.id and sol.is_active
          and not exists (select 1 from purchase_order_lines pol where pol.sales_order_line_id=sol.id and pol.is_active))

      union all
      select 'payment_followup:po:'||po.id, 'payment_followup', 'billing_payment'::text,
        '発注済み・未入金：顧客へ入金を確認し、入金済みに更新',
        '未入金または保留のまま発注されています。商品到着前に確認してください。',
        coalesce(po.confirmed_ship_date, po.scheduled_ship_date, po.ordered_date), '15:00'::time,
        so.id, po.id, null::uuid, null::uuid,
        so.customer_id, c.clinic_name, so.order_no, ${PRODUCT_SUMMARY},
        coalesce(po.confirmed_ship_date, po.scheduled_ship_date) as requested_date
      from purchase_orders po
      join purchase_order_lines pol on pol.purchase_order_id=po.id and pol.is_active
      join sales_order_lines sol on sol.id=pol.sales_order_line_id and sol.is_active
      join sales_orders so on so.id=sol.sales_order_id and so.is_active
      join customers c on c.id=so.customer_id
      where po.is_active and po.status<>'取消'
        and not exists (
          select 1 from invoice_lines il join invoices inv on inv.id=il.invoice_id and inv.is_active
          join sales_order_lines isol on isol.id=il.sales_order_line_id
          where isol.sales_order_id=so.id
          group by isol.sales_order_id having bool_and(inv.payment_status='paid')
        )
      group by po.id, po.ordered_date, po.confirmed_ship_date, po.scheduled_ship_date,
        so.id, so.customer_id, c.clinic_name, so.order_no

      union all
      select 'import_review_delay:ia:'||ia.id||':so:'||so.id, 'import_review_delay', 'import_delivery'::text,
        '納期遅延・輸入審査停止：地方厚生局へ理由を連絡',
        '納期予定日を過ぎていますが、輸入審査が完了していません。',
        coalesce(po.confirmed_ship_date, po.scheduled_ship_date, so.order_date), '10:00'::time,
        so.id, po.id, ia.id, null::uuid,
        so.customer_id, c.clinic_name, so.order_no, ${PRODUCT_SUMMARY},
        coalesce(po.confirmed_ship_date, po.scheduled_ship_date) as requested_date
      from import_applications ia join purchase_orders po on po.id=ia.purchase_order_id
      join purchase_order_lines pol on pol.purchase_order_id=po.id and pol.is_active
      join sales_order_lines sol on sol.id=pol.sales_order_line_id and sol.is_active
      join sales_orders so on so.id=sol.sales_order_id and so.is_active
      join customers c on c.id=so.customer_id
      where ia.is_active
        and coalesce(po.confirmed_ship_date, po.scheduled_ship_date, so.order_date) < $1::date
        and ia.import_permit_date is null
        and coalesce(ia.mhlw_status,'') <> '確認済（許可証受領）'
      group by ia.id, po.id, po.confirmed_ship_date, po.scheduled_ship_date,
        so.id, so.customer_id, c.clinic_name, so.order_no, so.order_date

      union all
      select 'delivery_delay:po:'||po.id||':so:'||so.id, 'delivery_delay', 'import_delivery'::text,
        '納期遅延・配送遅れ：メーカーに配送状況を確認',
        '輸入審査は完了していますが、納期確定日を過ぎても配送が完了していません。',
        coalesce(po.confirmed_ship_date, po.scheduled_ship_date, so.order_date), '10:00'::time,
        so.id, po.id, ia.id, sh.id,
        so.customer_id, c.clinic_name, so.order_no, ${PRODUCT_SUMMARY},
        coalesce(po.confirmed_ship_date, po.scheduled_ship_date) as requested_date
      from import_applications ia join purchase_orders po on po.id=ia.purchase_order_id
      join purchase_order_lines pol on pol.purchase_order_id=po.id and pol.is_active
      join sales_order_lines sol on sol.id=pol.sales_order_line_id and sol.is_active
      join sales_orders so on so.id=sol.sales_order_id and so.is_active
      join customers c on c.id=so.customer_id
      left join lateral (select s.id, s.delivered_date from shipments s where s.purchase_order_id=po.id and s.is_active order by s.created_at desc limit 1) sh on true
      where ia.is_active
        and coalesce(po.confirmed_ship_date, po.scheduled_ship_date, so.order_date) < $1::date
        and (ia.import_permit_date is not null or ia.mhlw_status='確認済（許可証受領）')
        and sh.delivered_date is null
      group by ia.id, po.id, po.confirmed_ship_date, po.scheduled_ship_date, sh.id,
        so.id, so.customer_id, c.clinic_name, so.order_no, so.order_date
    `, [businessDate]);

    for (const task of candidates.rows) {
      await this.db.query(`insert into todo_tasks
        (dedupe_key,rule_code,process,task_kind,title,detail,due_date,due_time,sales_order_id,purchase_order_id,
         import_application_id,shipment_id,customer_id,customer_name,order_no,product_summary,requested_date)
        values ($1,$2,$3,'auto',$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)
        on conflict (dedupe_key) do update set rule_code=excluded.rule_code, process=excluded.process,
          task_kind='auto', title=excluded.title, detail=excluded.detail, due_date=excluded.due_date, due_time=excluded.due_time,
          sales_order_id=excluded.sales_order_id, purchase_order_id=excluded.purchase_order_id,
          import_application_id=excluded.import_application_id, shipment_id=excluded.shipment_id,
          customer_id=excluded.customer_id, customer_name=excluded.customer_name, order_no=excluded.order_no,
          product_summary=excluded.product_summary, requested_date=excluded.requested_date, is_active=true,
          status=case when $17::boolean or todo_tasks.completion_kind='auto' then 'open' else todo_tasks.status end,
          completion_kind=case when $17::boolean or todo_tasks.completion_kind='auto' then null else todo_tasks.completion_kind end,
          completed_at=case when $17::boolean or todo_tasks.completion_kind='auto' then null else todo_tasks.completed_at end,
          completed_by=case when $17::boolean or todo_tasks.completion_kind='auto' then null else todo_tasks.completed_by end
        where not todo_tasks.is_user_edited`,
        [task.dedupe_key,task.rule_code,task.process,task.title,task.detail,task.due_date,task.due_time,
         task.sales_order_id,task.purchase_order_id,task.import_application_id,task.shipment_id,
         task.customer_id,task.customer_name,task.order_no,task.product_summary,task.requested_date,reopenCompleted]);
    }
    const keys = candidates.rows.map((task) => task.dedupe_key);
    await this.db.query(`update todo_tasks set status='completed', completion_kind='auto', completed_at=now()
      where is_active and status='open' and rule_code in ('purchase_required','payment_followup','import_review_delay','delivery_delay')
        and not (dedupe_key = any($1::text[]))`, [keys]);
  }

  async list(businessDate: string): Promise<TodoTaskEntity[]> {
    const result = await this.db.query<TaskRow>(`select * from todo_tasks
      where is_active and (status='open' or completed_at::date=$1::date)
      order by case when status='completed' then 1 else 0 end, due_date, due_time, created_at`, [businessDate]);
    return result.rows.map(mapTask);
  }

  async findById(id: string): Promise<TodoTaskEntity | null> {
    const result = await this.db.query<TaskRow>(
      `select * from todo_tasks where id=$1 and is_active`,
      [id],
    );
    return result.rows[0] ? mapTask(result.rows[0]) : null;
  }

  async create(task: TodoTaskEntity, actorId: string): Promise<TodoTaskEntity> {
    const result = await this.db.query<TaskRow>(`insert into todo_tasks
      (id,dedupe_key,rule_code,process,task_kind,title,detail,message_sender,message_recipient,due_date,due_time,sales_order_id,
       purchase_order_id,import_application_id,shipment_id,customer_id,customer_name,order_no,
       product_summary,requested_date,status,created_by,updated_by)
      values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,'open',$21,$21)
      returning *`, [task.id,task.dedupeKey,task.ruleCode,task.process,task.taskKind,task.title,task.detail,
      task.messageSender,task.messageRecipient,task.dueDate,task.dueTime,task.salesOrderId,task.purchaseOrderId,task.importApplicationId,
      task.shipmentId,task.customerId,task.customerName,task.orderNo,task.productSummary,
      task.requestedDate,actorId]);
    return mapTask(result.rows[0]);
  }

  async update(task: TodoTaskEntity, actorId: string): Promise<TodoTaskEntity | null> {
    const result = await this.db.query<TaskRow>(`update todo_tasks set
      process=$2, task_kind=$3, title=$4, detail=$5, message_sender=$6, message_recipient=$7,
      due_date=$8, due_time=$9, sales_order_id=$10, customer_id=$11, customer_name=$12,
      order_no=$13, product_summary=$14, requested_date=$15, is_user_edited=true, updated_by=$16
      where id=$1 and is_active returning *`,
    [task.id,task.process,task.taskKind,task.title,task.detail,task.messageSender,task.messageRecipient,
      task.dueDate,task.dueTime,task.salesOrderId,task.customerId,task.customerName,task.orderNo,
      task.productSummary,task.requestedDate,actorId]);
    return result.rows[0] ? mapTask(result.rows[0]) : null;
  }

  async setCompleted(id: string, completed: boolean, actorId: string): Promise<TodoTaskEntity | null> {
    const result = await this.db.query<TaskRow>(`update todo_tasks set status=$2,
      completion_kind=case when $2='completed' then 'manual' else null end,
      completed_at=case when $2='completed' then now() else null end,
      completed_by=case when $2='completed' then $3::uuid else null end,
      updated_by=$3::uuid where id=$1 and is_active returning *`, [id, completed?'completed':'open', actorId]);
    return result.rows[0] ? mapTask(result.rows[0]) : null;
  }
}

function mapTask(row: TaskRow): TodoTaskEntity {
  return {id:row.id,dedupeKey:row.dedupe_key,ruleCode:row.rule_code,process:row.process,taskKind:row.task_kind,title:row.title,
    detail:row.detail,messageSender:row.message_sender,messageRecipient:row.message_recipient,dueDate:row.due_date,dueTime:String(row.due_time).slice(0,5),salesOrderId:row.sales_order_id,
    purchaseOrderId:row.purchase_order_id,importApplicationId:row.import_application_id,shipmentId:row.shipment_id,
    customerId:row.customer_id,customerName:row.customer_name,orderNo:row.order_no,productSummary:row.product_summary,
    requestedDate:row.requested_date,status:row.status,completionKind:row.completion_kind,completedAt:row.completed_at};
}
