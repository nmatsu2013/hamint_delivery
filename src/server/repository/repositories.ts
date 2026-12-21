import type { RepositoryContext } from '../domain/repositories/unit-of-work.interface.js';
import type { Queryable } from './database.js';
import { PgAuditLogRepository } from './pg-audit-log.repository.js';
import { PgCustomerRepository } from './pg-customer.repository.js';
import { PgImportApplicationRepository } from './pg-import-application.repository.js';
import { PgInvoiceRepository } from './pg-invoice.repository.js';
import { PgLotRepository } from './pg-lot.repository.js';
import { PgPriceRepository } from './pg-price.repository.js';
import { PgProductRepository } from './pg-product.repository.js';
import { PgPurchaseOrderRepository } from './pg-purchase-order.repository.js';
import { PgSalesOrderRepository } from './pg-sales-order.repository.js';
import { PgShipmentRepository } from './pg-shipment.repository.js';
import { PgMasterTableRepository } from './pg-master-table.repository.js';
import { PgOptionRepository } from './pg-option.repository.js';
import { PgOrderManagementRepository } from './pg-order-management.repository.js';
import { PgOrderStatusNoteRepository } from './pg-order-status-note.repository.js';
import { PgQuotationRepository } from './pg-quotation.repository.js';
import { PgPaymentImportRepository } from './pg-payment-import.repository.js';
import { PgTodoTaskRepository } from './pg-todo-task.repository.js';
import { PgPurchaseOrderDocumentRepository } from './pg-purchase-order-document.repository.js';
import { PgBillingHierarchyRepository } from './pg-billing-hierarchy.repository.js';
import { PgInvoiceDocumentRepository } from './pg-invoice-document.repository.js';
import { PgExchangeRateRepository } from './pg-exchange-rate.repository.js';

export function createRepositories(db: Queryable): RepositoryContext {
  return {
    salesOrders: new PgSalesOrderRepository(db),
    purchaseOrders: new PgPurchaseOrderRepository(db),
    lots: new PgLotRepository(db),
    shipments: new PgShipmentRepository(db),
    invoices: new PgInvoiceRepository(db),
    importApplications: new PgImportApplicationRepository(db),
    prices: new PgPriceRepository(db),
    customers: new PgCustomerRepository(db),
    products: new PgProductRepository(db),
    auditLogs: new PgAuditLogRepository(db),
    masterTables: new PgMasterTableRepository(db),
    options: new PgOptionRepository(db),
    orderStatusNotes: new PgOrderStatusNoteRepository(db),
    quotations: new PgQuotationRepository(db),
    orderManagement: new PgOrderManagementRepository(db),
    paymentImports: new PgPaymentImportRepository(db),
    todoTasks: new PgTodoTaskRepository(db),
    purchaseOrderDocuments: new PgPurchaseOrderDocumentRepository(db),
    billingHierarchy: new PgBillingHierarchyRepository(db),
    invoiceDocuments: new PgInvoiceDocumentRepository(db),
    exchangeRates: new PgExchangeRateRepository(db),
  };
}
