import { lazy, Suspense, type ReactNode } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Box, CircularProgress, CssBaseline, ThemeProvider } from '@mui/material';


import { theme } from '@/theme/theme';
import { ToastProvider } from '@/components/Toast';
import { ConfirmProvider } from '@/components/Confirm';
import { AuthProvider, useAuth } from '@/features/auth/AuthProvider';
import { ForgotPasswordPage, LoginPage, RegisterPage, ResetPasswordPage } from '@/features/auth/AuthPages';
import { RoomProvider } from '@/features/rooms/RoomProvider';
import Onboarding from '@/features/rooms/Onboarding';
import AppLayout from '@/layouts/AppLayout';
import DashboardPage from '@/features/dashboard/DashboardPage';
import { isConfigured } from '@/lib/env';
import ConfigMissing from './ConfigMissing';

const ExpensesPage = lazy(() => import('@/features/expenses/ExpensesPage'));
const ContributionsPage = lazy(() => import('@/features/contributions/ContributionsPage'));
const IncomePage = lazy(() => import('@/features/income/IncomePage'));
const RentPage = lazy(() => import('@/features/rent/RentPage'));
const BudgetsPage = lazy(() => import('@/features/budgets/BudgetsPage'));
const ReportsPage = lazy(() => import('@/features/reports/ReportsPage'));
const ClosingPage = lazy(() => import('@/features/fund/ClosingPage'));
const MembersPage = lazy(() => import('@/features/members/MembersPage'));
const ActivityPage = lazy(() => import('@/features/activity/ActivityPage'));
const NotificationsPage = lazy(() => import('@/features/notifications/NotificationsPage'));
const SettingsPage = lazy(() => import('@/features/settings/SettingsPage'));

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 15_000, retry: (n, e) => n < 2 && !/permission|access|JWT/i.test(String((e as Error)?.message)), refetchOnWindowFocus: true, refetchOnReconnect: true } },
});
const Spinner = () => <Box sx={{ minHeight: '60dvh', display: 'grid', placeItems: 'center' }}><CircularProgress /></Box>;

function Protected({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) return <Spinner />;
  return user ? <>{children}</> : <Navigate to="/login" replace />;
}

function Private() {
  return (
    <Protected>
      <RoomProvider fallback={<Spinner />} empty={<Onboarding />}>
        <Routes>
          <Route element={<AppLayout />}>
            <Route index element={<DashboardPage />} />
            <Route path="expenses" element={<Suspense fallback={<Spinner />}><ExpensesPage /></Suspense>} />
            <Route path="contributions" element={<Suspense fallback={<Spinner />}><ContributionsPage /></Suspense>} />
            <Route path="income" element={<Suspense fallback={<Spinner />}><IncomePage /></Suspense>} />
            <Route path="rent" element={<Suspense fallback={<Spinner />}><RentPage /></Suspense>} />
            <Route path="budgets" element={<Suspense fallback={<Spinner />}><BudgetsPage /></Suspense>} />
            <Route path="reports" element={<Suspense fallback={<Spinner />}><ReportsPage /></Suspense>} />
            <Route path="closing" element={<Suspense fallback={<Spinner />}><ClosingPage /></Suspense>} />
            <Route path="members" element={<Suspense fallback={<Spinner />}><MembersPage /></Suspense>} />
            <Route path="activity" element={<Suspense fallback={<Spinner />}><ActivityPage /></Suspense>} />
            <Route path="notifications" element={<Suspense fallback={<Spinner />}><NotificationsPage /></Suspense>} />
            <Route path="settings" element={<Suspense fallback={<Spinner />}><SettingsPage /></Suspense>} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
      </RoomProvider>
    </Protected>
  );
}

export default function App() {
  if (!isConfigured) return <ThemeProvider theme={theme}><CssBaseline /><ConfigMissing /></ThemeProvider>;
  return (
    <ThemeProvider theme={theme} defaultMode="system" modeStorageKey="roommate.theme">
      <CssBaseline />
      <QueryClientProvider client={queryClient}>
        <ToastProvider><ConfirmProvider>
          <AuthProvider>
            <BrowserRouter>
              <Routes>
                <Route path="/login" element={<LoginPage />} />
                <Route path="/register" element={<RegisterPage />} />
                <Route path="/forgot-password" element={<ForgotPasswordPage />} />
                <Route path="/reset-password" element={<ResetPasswordPage />} />
                <Route path="/*" element={<Private />} />
              </Routes>
            </BrowserRouter>
          </AuthProvider>
        </ConfirmProvider></ToastProvider>
      </QueryClientProvider>
    </ThemeProvider>
  );
}
