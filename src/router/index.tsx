import { lazy, Suspense, type ReactNode, type LazyExoticComponent, type ComponentType } from 'react';
import { createBrowserRouter, Navigate, useLocation, useRouteError, isRouteErrorResponse, useNavigate } from 'react-router-dom';
import { Spin, Result, Button } from 'antd';
import { ROUTES } from '@/constants/routes';
import AuthLayout from '@/layouts/AuthLayout';
import Login from '@/pages/auth/Login';
import ForgetPassword from '@/pages/auth/ForgetPassword';
import ResetPassword from '@/pages/auth/ResetPassword';
import ActivateAccount from '@/pages/auth/ActivateAccount';
import NotFound from '@/pages/exception/404';
import Forbidden from '@/pages/exception/403';
import Dashboard from '@/pages/Dashboard';
import MainLayout from '@/layouts/MainLayout';
import { useAuthStore } from '@/stores/useAuthStore';

// 路由層錯誤回復：保留可重試及返回上一頁操作。
export function RouteErrorBoundary() {
  const error = useRouteError();
  const navigate = useNavigate();
  const description = isRouteErrorResponse(error)
    ? `${error.status} ${error.statusText || '頁面載入失敗'}`
    : '頁面發生非預期錯誤，請重新載入或返回上一頁。';

  return (
    <Result
      status="error"
      title="頁面載入失敗"
      subTitle={description}
      extra={[
        <Button key="retry" type="primary" onClick={() => window.location.reload()}>重新載入</Button>,
        <Button key="back" onClick={() => navigate(-1)}>返回上一頁</Button>,
      ]}
    />
  );
}

// 路由延遲載入封裝輔助 HOC
const withSuspense = <P extends object>(
  LazyComponent: LazyExoticComponent<ComponentType<P>>
) => {
  return (props: P) => (
    <Suspense
      fallback={
        <div className="h-full w-full flex items-center justify-center p-8 min-h-[200px]">
          <Spin size="large" description="頁面載入中..." />
        </div>
      }
    >
      <LazyComponent {...props} />
    </Suspense>
  );
};

// 延遲載入頁面組件
const Employee = withSuspense(lazy(() => import('@/pages/basic/employees')));
const Profile = withSuspense(lazy(() => import('@/pages/system/Profile')));
const UserList = withSuspense(lazy(() => import('@/pages/system/UserList')));
const RoleList = withSuspense(lazy(() => import('@/pages/system/RoleList')));
const SystemMaintenance = withSuspense(lazy(() => import('@/pages/system/SystemMaintenance')));
const GeneralTypeLayout = withSuspense(lazy(() => import('@/pages/system/general-types/GeneralTypeLayout')));
const DeletionAuditList = withSuspense(lazy(() => import('@/pages/system/deletion-audits/DeletionAuditList')));
const StorageList = withSuspense(lazy(() => import('@/pages/basic/storages/StorageList')));
const StorageInventoryList = withSuspense(lazy(() => import('@/pages/warehouse/inventory/StorageInventoryList')));
const MaterialInventoryList = withSuspense(lazy(() => import('@/pages/warehouse/material-inventory/MaterialInventoryList')));
const CustomerMaterialReceiptList = withSuspense(lazy(() => import('@/pages/warehouse/customer-material-receipt/CustomerMaterialReceiptList')));
const CustomerMaterialReceiptDrawer = withSuspense(lazy(() => import('@/pages/warehouse/customer-material-receipt/CustomerMaterialReceiptDrawer')));
const QuickRollTransfer = withSuspense(
  lazy(() =>
    import('@/pages/warehouse/material-inventory/QuickRollTransfer').then((module) => ({
      default: module.QuickRollTransfer,
    }))
  )
);
const StorageTransactionsList = withSuspense(lazy(() => import('@/pages/warehouse/inventory-movements/StorageTransactionsList')));
const ProductsList = withSuspense(lazy(() => import('@/pages/basic/products/ProductsList')));
const InventoryAdjustmentList = withSuspense(lazy(() => import('@/pages/warehouse/inventory-adjustments/InventoryAdjustmentList')));
const MaterialTransferList = withSuspense(lazy(() => import('@/pages/warehouse/material-transfers/MaterialTransferList')));
const BrandModelsLayout = withSuspense(lazy(() => import('@/pages/basic/brand-models/BrandModelsLayout')));
const OrdersList = withSuspense(lazy(() => import('@/pages/sales/orders/OrdersList')));
const PurchaseOrdersList = withSuspense(lazy(() => import('@/pages/purchase/orders/PurchaseOrdersList')));
const PurchaseOrderDrawer = withSuspense(lazy(() => import('@/pages/purchase/orders/PurchaseOrderDrawer')));
const PurchaseReceiptsList = withSuspense(lazy(() => import('@/pages/purchase/receipts/PurchaseReceiptsList')));
const PurchaseReceiptDrawer = withSuspense(lazy(() => import('@/pages/purchase/receipts/PurchaseReceiptDrawer')));
const SalesDeliveriesList = withSuspense(lazy(() => import('@/pages/sales/sales-deliveries/SalesDeliveriesList')));
const SalesDeliveryDrawer = withSuspense(lazy(() => import('@/pages/sales/sales-deliveries/SalesDeliveryDrawer')));
const CustomerStatementList = withSuspense(lazy(() => import('@/pages/sales/statements/CustomerStatementList')));
const ProductPricingList = withSuspense(lazy(() => import('@/pages/sales/pricing/ProductPricingList')));
const OrderDrawer = withSuspense(lazy(() => import('@/pages/sales/orders/OrderDrawer')));
const MaterialList = withSuspense(lazy(() => import('@/pages/basic/materials/MaterialList')));
const MoldList = withSuspense(lazy(() => import('@/pages/basic/molds/MoldList')));
const MachineList = withSuspense(lazy(() => import('@/pages/basic/machines/MachineList')));

// Named export 延遲載入
const WorkOrdersList = withSuspense(
  lazy(() =>
    import('@/pages/production-quality/work-orders/WorkOrdersList').then((module) => ({
      default: module.WorkOrdersList,
    }))
  )
);
const WorkOrderCostSettlementPage = withSuspense(
  lazy(() => import('@/pages/production-quality/work-order-cost-settlement/WorkOrderCostSettlementPage'))
);

const QcReceiptsList = withSuspense(lazy(() => import('@/pages/production-quality/qc-receipts/QcReceiptsList')));
const QcReceiptDrawer = withSuspense(lazy(() => import('@/pages/production-quality/qc-receipts/QcReceiptDrawer')));
const ProductionReceiptsList = withSuspense(lazy(() => import('@/pages/production-quality/production-receipts/ProductionReceiptsList')));
const ProductionReceiptDrawer = withSuspense(lazy(() => import('@/pages/production-quality/production-receipts/ProductionReceiptDrawer')));
const BusinessPartnerList = withSuspense(lazy(() => import('@/pages/basic/business-partners/BusinessPartnerList')));
const IqcList = withSuspense(lazy(() => import('@/pages/purchase/iqc-inspections/IqcList')));

// 路由守衛
function ProtectedRoute({ children }: { children: ReactNode }) {
  const token = useAuthStore((state) => state.token);
  const location = useLocation();
  if (!token) {
    const redirectUrl = encodeURIComponent(location.pathname + location.search);
    return <Navigate to={`${ROUTES.LOGIN}?redirect=${redirectUrl}`} replace />;
  }
  return children;
}

export const router = createBrowserRouter([
  {
    element: <AuthLayout />,
    errorElement: <RouteErrorBoundary />,
    children: [
      { path: ROUTES.LOGIN, element: <Login /> },
      { path: ROUTES.FORGET_PASSWORD, element: <ForgetPassword /> },
      { path: ROUTES.RESET_PASSWORD, element: <ResetPassword /> },
      { path: ROUTES.ACTIVATE_ACCOUNT, element: <ActivateAccount /> },
    ],
  },
  {
    path: ROUTES.HOME,
    element: (
      <ProtectedRoute>
        <MainLayout />
      </ProtectedRoute>
    ),
    errorElement: <RouteErrorBoundary />,
    children: [
      { index: true, element: <Dashboard /> },
      { path: 'basic/employees/:viewId?', element: <Employee /> },
      { path: 'profile', element: <Profile /> },
      { path: 'system/users/:viewId?', element: <UserList /> },
      { path: 'system/roles/:viewId?', element: <RoleList /> },
      { path: 'system/maintenance', element: <SystemMaintenance /> },
      { path: 'system/general-types', element: <GeneralTypeLayout /> },
      { path: 'system/deletion-audits', element: <DeletionAuditList /> },
      { path: 'basic/storages/:viewId?', element: <StorageList /> },
      { path: 'warehouse/inventory', element: <StorageInventoryList /> },
      { path: 'warehouse/material-inventory', element: <MaterialInventoryList /> },
      { path: 'warehouse/quick-transfer', element: <QuickRollTransfer /> },
      { path: 'warehouse/customer-material-receipt', element: <CustomerMaterialReceiptList /> },
      { path: 'warehouse/customer-material-receipt/create', element: <><CustomerMaterialReceiptList /><CustomerMaterialReceiptDrawer /></> },
      { path: 'warehouse/customer-material-receipt/:documentNumber', element: <><CustomerMaterialReceiptList /><CustomerMaterialReceiptDrawer /></> },
      { path: 'warehouse/inventory-movements', element: <StorageTransactionsList /> },
      { path: 'basic/products/:viewId?', element: <ProductsList /> },
      { path: 'warehouse/inventory-adjustments/:viewId?', element: <InventoryAdjustmentList /> },
      { path: 'warehouse/material-transfers', element: <MaterialTransferList /> },
      { path: 'basic/brand-models', element: <BrandModelsLayout /> },
      { path: 'basic/materials/:viewId?', element: <MaterialList /> },
      { path: 'basic/molds/:viewId?', element: <MoldList /> },
      { path: 'basic/machines/:viewId?', element: <MachineList /> },
      { path: 'purchase/iqc-inspections', element: <IqcList /> },
      { path: 'production-quality/work-orders/:viewId?', element: <WorkOrdersList /> },
      { path: 'production-quality/work-order-cost-settlement', element: <WorkOrderCostSettlementPage /> },
      { path: 'production-quality/qc-receipts', element: <QcReceiptsList /> },
      { path: 'production-quality/qc-receipts/:id', element: <><QcReceiptsList /><QcReceiptDrawer /></> },
      { path: 'production-quality/production-receipts', element: <ProductionReceiptsList /> },
      { path: 'production-quality/production-receipts/:id', element: <><ProductionReceiptsList /><ProductionReceiptDrawer /></> },
      { path: 'sales/orders', element: <OrdersList /> },
      { path: 'sales/orders/:id', element: <><OrdersList /><OrderDrawer /></> },
      { path: 'sales/sales-deliveries', element: <SalesDeliveriesList /> },
      { path: 'sales/sales-deliveries/:id', element: <><SalesDeliveriesList /><SalesDeliveryDrawer /></> },
      { path: 'sales/statements', element: <CustomerStatementList /> },
      { path: 'sales/pricing', element: <ProductPricingList /> },

      { path: 'purchase/orders', element: <PurchaseOrdersList /> },
      { path: 'purchase/orders/:id', element: <><PurchaseOrdersList /><PurchaseOrderDrawer /></> },
      { path: 'purchase/receipts', element: <PurchaseReceiptsList /> },
      { path: 'purchase/receipts/:id', element: <><PurchaseReceiptsList /><PurchaseReceiptDrawer /></> },
      { path: 'purchase/mold-receipts', element: <PurchaseReceiptsList /> },
      { path: 'purchase/mold-receipts/:id', element: <><PurchaseReceiptsList /><PurchaseReceiptDrawer /></> },

      { path: 'basic/business-partners/:viewId?', element: <BusinessPartnerList /> },
    ]
  },
  { path: ROUTES.FORBIDDEN, element: <Forbidden />, errorElement: <RouteErrorBoundary /> },
  { path: '*', element: <NotFound />, errorElement: <RouteErrorBoundary /> },
]);
