import type { Actor } from '../entities/actor.entity.js';
import type { IAuditLogRepository } from './audit-log.repository.interface.js';
import type { ICustomerRepository } from './customer.repository.interface.js';
import type { IImportApplicationRepository } from './import-application.repository.interface.js';
import type { IInvoiceRepository } from './invoice.repository.interface.js';
import type { ILotRepository } from './lot.repository.interface.js';
import type { IPriceRepository } from './price.repository.interface.js';
import type { IProductRepository } from './product.repository.interface.js';
import type { IPurchaseOrderRepository } from './purchase-order.repository.interface.js';
import type { ISalesOrderRepository } from './sales-order.repository.interface.js';
import type { IShipmentRepository } from './shipment.repository.interface.js';
import type { IMasterTableRepository } from './master-table.repository.interface.js';
import type { IOptionRepository } from './option.repository.interface.js';
import type { IOrderManagementRepository } from './order-management.repository.interface.js';
import type { IOrderStatusNoteRepository } from './order-status-note.repository.interface.js';
import type { IQuotationRepository } from './quotation.repository.interface.js';
import type { IPaymentImportRepository } from './payment-import.repository.interface.js';
import type { ITodoTaskRepository } from './todo-task.repository.interface.js';
import type { IPurchaseOrderDocumentRepository } from './purchase-order-document.repository.interface.js';
import type { IBillingHierarchyRepository } from './billing-hierarchy.repository.interface.js';
import type { IInvoiceDocumentRepository } from './invoice-document.repository.interface.js';
import type { IExchangeRateRepository } from './exchange-rate.repository.interface.js';

export interface RepositoryContext {
  salesOrders: ISalesOrderRepository;
  purchaseOrders: IPurchaseOrderRepository;
  lots: ILotRepository;
  shipments: IShipmentRepository;
  invoices: IInvoiceRepository;
  importApplications: IImportApplicationRepository;
  prices: IPriceRepository;
  customers: ICustomerRepository;
  products: IProductRepository;
  auditLogs: IAuditLogRepository;
  masterTables: IMasterTableRepository;
  options: IOptionRepository;
  orderStatusNotes: IOrderStatusNoteRepository;
  quotations: IQuotationRepository;
  orderManagement: IOrderManagementRepository;
  paymentImports: IPaymentImportRepository;
  todoTasks: ITodoTaskRepository;
  purchaseOrderDocuments: IPurchaseOrderDocumentRepository;
  billingHierarchy: IBillingHierarchyRepository;
  invoiceDocuments: IInvoiceDocumentRepository;
  /** Optional keeps lightweight test repository contexts backwards-compatible. */
  exchangeRates?: IExchangeRateRepository;
}

/**
 * トランザクション境界。service はこのインターフェースにのみ依存する。
 * run() のコールバックに渡されるリポジトリは同一トランザクションに束縛される。
 */
export interface IUnitOfWork {
  readonly repos: RepositoryContext;
  run<T>(work: (repos: RepositoryContext) => Promise<T>, actor?: Actor): Promise<T>;
}
