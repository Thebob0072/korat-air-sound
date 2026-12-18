import { Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { lazy, Suspense } from 'react';
import { Toaster } from 'sonner';
import Sidebar from '@/components/Sidebar';
import POSDashboard from '@/pages/POSDashboard';
import Dashboard from '@/pages/Dashboard';
import OrdersPage from '@/pages/OrdersPage';
import OrderDetailPage from '@/pages/OrderDetailPage';
import ProductsPage from '@/pages/ProductsPage';
import ReportsPage from '@/pages/ReportsPage';
import CustomersPage from '@/pages/CustomersPage';
import CustomerDetailPage from '@/pages/CustomerDetailPage';
import ReceivablesPage from '@/pages/ReceivablesPage';
import PinPage from '@/pages/PinPage';
import ExpensesPage from '@/pages/ExpensesPage';
import SecuritySettingsPage from '@/pages/SecuritySettingsPage';
import { BusinessProvider, useBusiness } from '@/context/BusinessContext';
import { AccountProvider } from '@/context/AccountContext';
import { DesktopAuthProvider } from '@/context/DesktopAuthContext';
import { hasPin, hasPinSession } from '@/lib/pin';

const DesignPreviewPage = import.meta.env.DEV
  ? lazy(() => import('@/pages/DesignPreviewPage'))
  : null;
const TauriRuntimePreviewPage = import.meta.env.DEV
  ? lazy(() => import('@/pages/TauriRuntimePreviewPage'))
  : null;
const isTauriRuntime =
  typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

function BusinessGuard({ children }: { children: React.ReactNode }) {
  const { selected } = useBusiness();
  const location = useLocation();
  if (!selected) {
    return <Navigate to="/" state={{ from: location.pathname }} replace />;
  }
  if (!isTauriRuntime && hasPin(selected.id) && !hasPinSession(selected.id)) {
    return (
      <Navigate
        to={`/pin?to=${encodeURIComponent(location.pathname)}`}
        replace
      />
    );
  }
  return <>{children}</>;
}

function AppInner() {
  return (
    <Routes>
      {import.meta.env.DEV && (
        <>
          {DesignPreviewPage && (
            <Route
              path="/design-preview"
              element={<Suspense fallback={<p>กำลังเปิดตัวอย่างการออกแบบ…</p>}><DesignPreviewPage /></Suspense>}
            />
          )}
          {isTauriRuntime && TauriRuntimePreviewPage && (
            <Route
              path="/tauri-preview"
              element={<Suspense fallback={<p>กำลังตรวจสอบ Tauri Runtime…</p>}><TauriRuntimePreviewPage /></Suspense>}
            />
          )}
        </>
      )}
      {/* Local PIN gate — no business selection or signup flow */}
      <Route path="/pin" element={<PinPage />} />

      {/* All app routes — guarded, with sidebar */}
      <Route
        path="*"
        element={
          <BusinessGuard>
            <div className="flex min-h-screen bg-[#ECEAE6]">
              <Sidebar />
              {/* pt-12 = height of mobile top bar; removed on lg+ */}
              <div className="flex-1 flex flex-col min-w-0 pt-12 md:pt-0">
                <main className="flex-1 mx-auto px-4 sm:px-8 py-6 sm:py-8 max-w-screen-xl w-full">
                  <Routes>
                    <Route path="/" element={<POSDashboard />} />
                    <Route path="/dashboard" element={<Dashboard />} />
                    <Route path="/orders" element={<OrdersPage />} />
                    <Route path="/orders/:id" element={<OrderDetailPage />} />
                    <Route path="/products" element={<ProductsPage />} />
                    <Route path="/customers" element={<CustomersPage />} />
                    <Route path="/customers/:id" element={<CustomerDetailPage />} />
                    <Route path="/receivables" element={<ReceivablesPage />} />
                    <Route path="/reports" element={<ReportsPage />} />
                    <Route path="/expenses" element={<ExpensesPage />} />
                    <Route path="/settings/security" element={<SecuritySettingsPage />} />
                  </Routes>
                </main>
              </div>
            </div>
          </BusinessGuard>
        }
      />
    </Routes>
  );
}

export default function App() {
  return (
    <AccountProvider>
      <BusinessProvider>
        <DesktopAuthProvider>
          <AppInner />
        </DesktopAuthProvider>
        <Toaster richColors position="top-right" />
      </BusinessProvider>
    </AccountProvider>
  );
}
