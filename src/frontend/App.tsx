import { useEffect } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { api } from './lib/apiClient';
import { useAuthStore } from './store/authStore';
import type { Actor } from './types/api';
import { AppLayout } from './components/layouts/AppLayout';
import { ProtectedRoute } from './components/layouts/ProtectedRoute';
import { LoginPage } from './pages/LoginPage';
import { OrdersListPage } from './pages/OrdersListPage';
import { OrderDetailPage } from './pages/OrderDetailPage';
import { CreateSalesOrderPage } from './pages/CreateSalesOrderPage';
import { PurchaseOrdersPage } from './pages/PurchaseOrdersPage';
import { ImportsPage } from './pages/ImportsPage';
import { BillingPage } from './pages/BillingPage';
import { MasterPage } from './pages/MasterPage';
import { CustomerCreatePage, CustomerProfilePage, CustomersPage, DoctorProfilePage } from './pages/MedicalProfilesPage';
import { TodoPage } from './pages/TodoPage';
import { PurchaseOrderDocumentsPage } from './pages/PurchaseOrderDocumentsPage';
import { PurchaseOrderDocumentEditorPage } from './pages/PurchaseOrderDocumentEditorPage';
import { InvoiceDocumentPage } from './pages/InvoiceDocumentPage';
import { BillingHierarchyPage } from './pages/BillingHierarchyPage';
import { BillingAccountDetailPage } from './pages/BillingAccountDetailPage';
import { WarehousePage } from './pages/WarehousePage';
import { ShipmentsPage } from './pages/ShipmentsPage';

export default function App() {
  const token = useAuthStore((state) => state.token);
  const setActor = useAuthStore((state) => state.setActor);
  const logout = useAuthStore((state) => state.logout);

  useEffect(() => {
    if (!token) {
      return;
    }
    // 起動時にプロフィールを再取得し、トークンの有効性を確認する。
    api
      .get<Actor>('/me')
      .then((me) => setActor(me))
      .catch(() => logout());
  }, [token, setActor, logout]);

  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route
        element={
          <ProtectedRoute>
            <AppLayout />
          </ProtectedRoute>
        }
      >
        <Route index element={<Navigate to="/orders" replace />} />
        <Route path="/todos" element={<TodoPage />} />
        <Route path="/orders" element={<OrdersListPage />} />
        <Route path="/order-management" element={<Navigate to="/orders" replace />} />
        <Route path="/orders/new" element={<CreateSalesOrderPage />} />
        <Route path="/orders/:id" element={<OrderDetailPage />} />
        <Route path="/purchase-orders" element={<PurchaseOrdersPage />} />
        <Route path="/purchase-documents" element={<PurchaseOrderDocumentsPage />} />
        <Route path="/purchase-documents/new" element={<PurchaseOrderDocumentEditorPage />} />
        <Route path="/purchase-documents/:id" element={<PurchaseOrderDocumentEditorPage />} />
        <Route path="/imports" element={<ImportsPage />} />
        <Route path="/warehouse" element={<WarehousePage />} />
        <Route path="/shipments" element={<ShipmentsPage />} />
        <Route path="/billing" element={<BillingPage />} />
        <Route path="/billing/:invoiceId/document/:documentId" element={<InvoiceDocumentPage />} />
        <Route path="/billing/import" element={<Navigate to="/billing" replace />} />
        <Route path="/billing-accounts" element={<BillingHierarchyPage />} />
        <Route path="/billing-accounts/:billingAccountId" element={<BillingAccountDetailPage />} />
        <Route path="/traceability" element={<Navigate to="/orders" replace />} />
        <Route path="/master" element={<MasterPage />} />
        <Route path="/customers" element={<CustomersPage />} />
        <Route path="/customers/new" element={<CustomerCreatePage />} />
        <Route path="/customers/:customerId" element={<CustomerProfilePage />} />
        <Route path="/customers/:customerId/doctors/:doctorId" element={<DoctorProfilePage />} />
      </Route>
      <Route path="*" element={<Navigate to="/orders" replace />} />
    </Routes>
  );
}
