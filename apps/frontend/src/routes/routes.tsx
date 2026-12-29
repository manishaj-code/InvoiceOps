import { lazy, type ReactElement } from 'react';
import type { RouteObject } from 'react-router';
import { RequireAuth, RequireCapability, RequireEmailIntake } from '@/features/auth/guards';
import { LoginPage } from '@/features/auth/LoginPage';
import { SignupPage } from '@/features/auth/SignupPage';
import { AppLayout } from '@/layouts/AppLayout';
import { NotFoundPage } from '@/pages/NotFoundPage';
import { RouteErrorPage } from '@/pages/RouteErrorPage';
import type { Capability } from '@/types/auth';

// One chunk per screen, so charts and the PDF viewer load only where they are used.
const DashboardPage = lazy(async () => ({
  default: (await import('@/features/dashboard/DashboardPage')).DashboardPage,
}));
const InvoiceListPage = lazy(async () => ({
  default: (await import('@/features/invoices/InvoiceListPage')).InvoiceListPage,
}));
const UploadPage = lazy(async () => ({
  default: (await import('@/features/invoices/upload/UploadPage')).UploadPage,
}));
const InvoiceDetailPage = lazy(async () => ({
  default: (await import('@/features/invoices/detail/InvoiceDetailPage')).InvoiceDetailPage,
}));
const VendorListPage = lazy(async () => ({
  default: (await import('@/features/vendors/VendorListPage')).VendorListPage,
}));
const VendorDetailPage = lazy(async () => ({
  default: (await import('@/features/vendors/VendorDetailPage')).VendorDetailPage,
}));
const PaymentListPage = lazy(async () => ({
  default: (await import('@/features/payments/PaymentListPage')).PaymentListPage,
}));
const PaymentCreatePage = lazy(async () => ({
  default: (await import('@/features/payments/PaymentCreatePage')).PaymentCreatePage,
}));
const PaymentDetailPage = lazy(async () => ({
  default: (await import('@/features/payments/PaymentDetailPage')).PaymentDetailPage,
}));
const ReconciliationPage = lazy(async () => ({
  default: (await import('@/features/reconciliation/ReconciliationPage')).ReconciliationPage,
}));
const ImportPage = lazy(async () => ({
  default: (await import('@/features/reconciliation/ImportPage')).ImportPage,
}));
const AddTransactionPage = lazy(async () => ({
  default: (await import('@/features/reconciliation/AddTransactionPage')).AddTransactionPage,
}));
const StatementPage = lazy(async () => ({
  default: (await import('@/features/reconciliation/StatementPage')).StatementPage,
}));
const OrganizationPage = lazy(async () => ({
  default: (await import('@/features/settings/OrganizationPage')).OrganizationPage,
}));
const ProfilePage = lazy(async () => ({
  default: (await import('@/features/settings/ProfilePage')).ProfilePage,
}));
const UsersPage = lazy(async () => ({
  default: (await import('@/features/settings/UsersPage')).UsersPage,
}));

const ReviewQueuePage = lazy(async () => ({
  default: (await import('@/features/approvals/ReviewQueuePage')).ReviewQueuePage,
}));
const TodayPage = lazy(async () => ({
  default: (await import('@/features/worklist/TodayPage')).TodayPage,
}));
const AssistantPage = lazy(async () => ({
  default: (await import('@/features/assistant/AssistantPage')).AssistantPage,
}));
const ReportsPage = lazy(async () => ({
  default: (await import('@/features/reports/ReportsPage')).ReportsPage,
}));

const EmailListPage = lazy(async () => ({
  default: (await import('@/features/email-intake/EmailListPage')).EmailListPage,
}));
const EmailIntakeSettingsPage = lazy(async () => ({
  default: (await import('@/features/email-intake/EmailIntakeSettingsPage'))
    .EmailIntakeSettingsPage,
}));

type Screen = readonly [path: string, capability?: Capability];

/** The screen for each path below. */
const PAGES: Record<string, ReactElement> = {
  '/': <DashboardPage />,
  '/today': <TodayPage />,
  '/invoices': <InvoiceListPage />,
  '/invoices/upload': <UploadPage />,
  '/invoices/email': <EmailListPage />,
  '/invoices/:invoiceId': <InvoiceDetailPage />,
  '/vendors': <VendorListPage />,
  '/vendors/:vendorId': <VendorDetailPage />,
  '/reviews': <ReviewQueuePage />,
  '/payments': <PaymentListPage />,
  '/payments/new': <PaymentCreatePage />,
  '/payments/:paymentId': <PaymentDetailPage />,
  '/reconciliation': <ReconciliationPage />,
  '/reconciliation/import': <ImportPage />,
  '/reconciliation/add': <AddTransactionPage />,
  '/reconciliation/:statementId': <StatementPage />,
  '/assistant': <AssistantPage />,
  '/reports': <ReportsPage />,
  '/settings/users': <UsersPage />,
  '/settings/organization': <OrganizationPage />,
  '/settings/email-intake': <EmailIntakeSettingsPage />,
  '/settings/profile': <ProfilePage />,
};

/** Screen paths (docs/19). */
const SCREENS: readonly Screen[] = [
  ['/', 'dashboard.view'],
  ['/today', 'dashboard.view'],
  ['/invoices', 'invoice.view'],
  ['/invoices/upload', 'invoice.upload'],
  ['/invoices/email', 'invoice.upload'],
  ['/invoices/:invoiceId', 'invoice.view'],
  ['/reviews', 'invoice.view'],
  ['/vendors', 'vendor.view'],
  ['/vendors/:vendorId', 'vendor.view'],
  ['/payments', 'payment.view'],
  ['/payments/new', 'payment.write'],
  ['/payments/:paymentId', 'payment.view'],
  ['/reconciliation', 'recon.manage'],
  ['/reconciliation/import', 'bank.import'],
  ['/reconciliation/add', 'bank.import'],
  ['/reconciliation/:statementId', 'recon.manage'],
  ['/assistant', 'invoice.upload'],
  ['/reports', 'report.view'],
  ['/settings/users', 'user.manage'],
  ['/settings/organization', 'org.manage'],
  ['/settings/email-intake', 'email.manage'],
  ['/settings/profile'],
];

/** Screens that exist only while the server has email intake switched on. */
const EMAIL_SCREENS = new Set(['/invoices/email', '/settings/email-intake']);

function screenRoute([path, capability]: Screen): RouteObject {
  const page = { path, element: PAGES[path] };
  const screen: RouteObject = capability
    ? { element: <RequireCapability capability={capability} />, children: [page] }
    : page;
  // The switch is checked first: a screen that is off is missing, not forbidden.
  return EMAIL_SCREENS.has(path) ? { element: <RequireEmailIntake />, children: [screen] } : screen;
}

export const routes: RouteObject[] = [
  {
    errorElement: <RouteErrorPage />,
    children: [
      { path: '/login', element: <LoginPage /> },
      { path: '/signup', element: <SignupPage /> },
      {
        element: <RequireAuth />,
        children: [
          {
            element: <AppLayout />,
            children: [
              {
                // Inner boundary keeps the navigation usable when one screen fails.
                errorElement: <RouteErrorPage />,
                children: [...SCREENS.map(screenRoute), { path: '*', element: <NotFoundPage /> }],
              },
            ],
          },
        ],
      },
    ],
  },
];
