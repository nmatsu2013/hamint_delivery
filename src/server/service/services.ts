import type { IUnitOfWork } from '../domain/repositories/unit-of-work.interface.js';
import type { AiOrderService } from './ai-order.service.js';
import { AuditLogService } from './audit-log.service.js';
import { BillingService } from './billing.service.js';
import { DashboardService } from './dashboard.service.js';
import { ImportApplicationService } from './import-application.service.js';
import { MasterDataService } from './master-data.service.js';
import { MasterTableService } from './master-table.service.js';
import { OptionService } from './option.service.js';
import { OrderManagementService } from './order-management.service.js';
import { PurchaseOrderService } from './purchase-order.service.js';
import { QuotationService } from './quotation.service.js';
import { SalesOrderService } from './sales-order.service.js';
import { ShipmentService } from './shipment.service.js';
import { TraceabilityService } from './traceability.service.js';
import { WarehouseService } from './warehouse.service.js';
import { PaymentImportService } from './payment-import.service.js';
import { TodoTaskService } from './todo-task.service.js';
import { PurchaseOrderDocumentService } from './purchase-order-document.service.js';
import { OrderDocumentService } from './order-document.service.js';
import { SimpleOrderDocumentExtractor } from '../adapter/order-document-extractor.js';

export interface Services {
  salesOrders: SalesOrderService;
  purchaseOrders: PurchaseOrderService;
  shipments: ShipmentService;
  warehouse: WarehouseService;
  billing: BillingService;
  traceability: TraceabilityService;
  dashboard: DashboardService;
  masterData: MasterDataService;
  masterTables: MasterTableService;
  importApplications: ImportApplicationService;
  auditLogs: AuditLogService;
  options: OptionService;
  quotations: QuotationService;
  orderManagement: OrderManagementService;
  paymentImports: PaymentImportService;
  todoTasks: TodoTaskService;
  purchaseOrderDocuments: PurchaseOrderDocumentService;
  /** 注文書ファイルの添付・抽出（GAP-08）。 */
  orderDocuments: OrderDocumentService;
  /** AI_ORDER_ENABLED=true のときだけruntimeで組み立てる。 */
  aiOrder?: AiOrderService;
}

export function createServices(uow: IUnitOfWork): Services {
  const salesOrders = new SalesOrderService(uow);
  const billing = new BillingService(uow);
  const masterData = new MasterDataService(uow);
  return {
    salesOrders,
    purchaseOrders: new PurchaseOrderService(uow),
    shipments: new ShipmentService(uow),
    warehouse: new WarehouseService(uow),
    billing,
    traceability: new TraceabilityService(uow),
    dashboard: new DashboardService(uow),
    masterData,
    masterTables: new MasterTableService(uow),
    importApplications: new ImportApplicationService(uow),
    auditLogs: new AuditLogService(uow),
    options: new OptionService(uow),
    quotations: new QuotationService(uow, salesOrders),
    orderManagement: new OrderManagementService(uow),
    paymentImports: new PaymentImportService(uow,billing,masterData),
    todoTasks: new TodoTaskService(uow),
    purchaseOrderDocuments: new PurchaseOrderDocumentService(uow),
    orderDocuments: new OrderDocumentService(new SimpleOrderDocumentExtractor(), uow),
  };
}
