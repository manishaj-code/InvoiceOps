// Every HTTP route the API serves, with who may call it (docs/21). The security
// suite compares this list with the generated OpenAPI document, so a new route
// cannot be added without saying who may use it.
import type { Capability } from '../../src/common/permissions';

export type Access = Capability | 'public' | 'authenticated';
export type Method = 'get' | 'post' | 'put' | 'patch' | 'delete';

/** Ids of records owned by one organization, used to attack from another. */
export interface Targets {
  invoice: string;
  vendor: string;
  otherVendor: string;
  payment: string;
  allocation: string;
  statement: string;
  transaction: string;
  match: string;
  duplicate: string;
  user: string;
}

export interface Route {
  method: Method;
  /** Path below /api, with `{name}` parameters as the OpenAPI document has them. */
  path: string;
  access: Access;
  /**
   * Present when the route reads or changes a record chosen by the caller: the
   * path and a body that passes validation, aimed at another organization.
   */
  foreign?: (t: Targets) => { path: string; body?: object };
}

const at = (path: string) => () => ({ path });

export const ROUTES: Route[] = [
  { method: 'get', path: '/health', access: 'public' },
  { method: 'post', path: '/auth/signup', access: 'public' },
  { method: 'post', path: '/auth/login', access: 'public' },
  { method: 'post', path: '/auth/logout', access: 'authenticated' },
  { method: 'get', path: '/auth/me', access: 'authenticated' },
  { method: 'patch', path: '/users/me', access: 'authenticated' },
  { method: 'get', path: '/extraction/provider', access: 'authenticated' },

  { method: 'get', path: '/users', access: 'user.manage' },
  { method: 'post', path: '/users', access: 'user.manage' },
  {
    method: 'patch',
    path: '/users/{id}',
    access: 'user.manage',
    foreign: (t) => ({ path: `/users/${t.user}`, body: { name: 'Taken' } }),
  },
  { method: 'get', path: '/organization', access: 'org.manage' },
  { method: 'patch', path: '/organization', access: 'org.manage' },
  { method: 'get', path: '/organization/email-intake', access: 'email.manage' },
  { method: 'put', path: '/organization/email-intake', access: 'email.manage' },
  {
    method: 'delete',
    path: '/organization/email-intake',
    access: 'email.manage',
  },
  {
    method: 'post',
    path: '/organization/email-intake/test',
    access: 'email.manage',
  },
  {
    method: 'post',
    path: '/organization/email-intake/enabled',
    access: 'email.manage',
  },
  {
    method: 'post',
    path: '/organization/email-intake/check',
    access: 'email.manage',
  },
  { method: 'get', path: '/email-intake/messages', access: 'invoice.upload' },
  {
    method: 'post',
    path: '/email-intake/messages/{id}/release',
    access: 'invoice.upload',
  },
  {
    method: 'post',
    path: '/email-intake/messages/{id}/reject',
    access: 'invoice.upload',
  },
  {
    method: 'post',
    path: '/email-intake/messages/{id}/retry',
    access: 'invoice.upload',
  },

  { method: 'get', path: '/dashboard/summary', access: 'dashboard.view' },
  { method: 'get', path: '/dashboard/trends', access: 'dashboard.view' },
  { method: 'get', path: '/dashboard/filters', access: 'dashboard.view' },
  { method: 'get', path: '/worklist', access: 'dashboard.view' },

  { method: 'post', path: '/invoices/upload', access: 'invoice.upload' },
  { method: 'get', path: '/invoices/upload-limits', access: 'invoice.upload' },
  { method: 'get', path: '/invoices', access: 'invoice.view' },
  {
    method: 'get',
    path: '/invoices/{id}',
    access: 'invoice.view',
    foreign: (t) => ({ path: `/invoices/${t.invoice}` }),
  },
  {
    method: 'patch',
    path: '/invoices/{id}',
    access: 'invoice.correct',
    foreign: (t) => ({
      path: `/invoices/${t.invoice}`,
      body: {
        version: 1,
        fields: [{ fieldKey: 'invoice.number', value: 'X-1' }],
      },
    }),
  },
  {
    method: 'post',
    path: '/invoices/{id}/fields/review',
    access: 'invoice.correct',
    foreign: (t) => ({
      path: `/invoices/${t.invoice}/fields/review`,
      body: { version: 1 },
    }),
  },
  ...(['job', 'activity', 'document', 'document/signed-url'] as const).map(
    (leaf): Route => ({
      method: 'get',
      path: `/invoices/{id}/${leaf}`,
      access: 'invoice.view',
      foreign: (t) => ({ path: `/invoices/${t.invoice}/${leaf}` }),
    }),
  ),
  ...(['extraction', 'validation', 'duplicates'] as const).map(
    (leaf): Route => ({
      method: 'get',
      path: `/invoices/{id}/${leaf}`,
      access: 'invoice.view',
      foreign: (t) => ({ path: `/invoices/${t.invoice}/${leaf}` }),
    }),
  ),
  ...(
    [
      ['process', 'invoice.process'],
      ['retry', 'invoice.process'],
      ['validate', 'invoice.correct'],
      ['submit', 'invoice.submit'],
      ['approve', 'invoice.approve'],
      ['reopen', 'invoice.reopen'],
      ['reject', 'invoice.approve'],
    ] as const
  ).map(([leaf, access]): Route => ({
    method: 'post',
    path: `/invoices/{id}/${leaf}`,
    access,
    foreign: (t) => ({
      path: `/invoices/${t.invoice}/${leaf}`,
      body:
        leaf === 'reject' || leaf === 'reopen' ? { comment: 'No' } : undefined,
    }),
  })),
  {
    method: 'post',
    path: '/invoices/{id}/vendor',
    access: 'vendor.write',
    foreign: (t) => ({
      path: `/invoices/${t.invoice}/vendor`,
      body: { vendorId: t.vendor },
    }),
  },
  {
    method: 'post',
    path: '/invoices/{id}/vendor/create',
    access: 'vendor.write',
    foreign: (t) => ({ path: `/invoices/${t.invoice}/vendor/create` }),
  },
  {
    method: 'get',
    path: '/invoices/{id}/payments',
    access: 'payment.view',
    foreign: (t) => ({ path: `/invoices/${t.invoice}/payments` }),
  },
  {
    method: 'post',
    path: '/invoices/{id}/adjustments',
    access: 'adjustment.write',
    foreign: (t) => ({
      path: `/invoices/${t.invoice}/adjustments`,
      body: { amount: '1.00', reason: 'No' },
    }),
  },
  {
    method: 'post',
    path: '/duplicates/{id}/decision',
    access: 'invoice.correct',
    foreign: (t) => ({
      path: `/duplicates/${t.duplicate}/decision`,
      body: { decision: 'DISMISSED' },
    }),
  },

  { method: 'get', path: '/approvals', access: 'invoice.view' },
  { method: 'get', path: '/approvals/count', access: 'invoice.view' },

  { method: 'get', path: '/vendors', access: 'vendor.view' },
  { method: 'get', path: '/vendors/suggest', access: 'vendor.view' },
  { method: 'post', path: '/vendors', access: 'vendor.write' },
  {
    method: 'get',
    path: '/vendors/{id}',
    access: 'vendor.view',
    foreign: (t) => ({ path: `/vendors/${t.vendor}` }),
  },
  {
    method: 'get',
    path: '/vendors/{id}/invoices',
    access: 'vendor.view',
    foreign: (t) => ({ path: `/vendors/${t.vendor}/invoices` }),
  },
  {
    method: 'get',
    path: '/vendors/{id}/payments',
    access: 'payment.view',
    foreign: (t) => ({ path: `/vendors/${t.vendor}/payments` }),
  },
  {
    method: 'patch',
    path: '/vendors/{id}',
    access: 'vendor.write',
    foreign: (t) => ({
      path: `/vendors/${t.vendor}`,
      body: { name: 'Taken' },
    }),
  },
  {
    method: 'post',
    path: '/vendors/{id}/deactivate',
    access: 'vendor.admin',
    foreign: (t) => ({ path: `/vendors/${t.vendor}/deactivate` }),
  },
  {
    method: 'post',
    path: '/vendors/{id}/merge',
    access: 'vendor.admin',
    foreign: (t) => ({
      path: `/vendors/${t.vendor}/merge`,
      body: { intoId: t.otherVendor, confirm: true },
    }),
  },

  { method: 'get', path: '/payments', access: 'payment.view' },
  {
    method: 'post',
    path: '/payments',
    access: 'payment.write',
    foreign: (t) => ({
      path: '/payments',
      body: {
        vendorId: t.vendor,
        paymentDate: '2026-12-01',
        amount: '1.00',
        currency: 'USD',
      },
    }),
  },
  {
    method: 'get',
    path: '/payments/{id}',
    access: 'payment.view',
    foreign: (t) => ({ path: `/payments/${t.payment}` }),
  },
  {
    method: 'post',
    path: '/payments/{id}/allocations',
    access: 'payment.write',
    foreign: (t) => ({
      path: `/payments/${t.payment}/allocations`,
      body: { allocations: [{ invoiceId: t.invoice, amount: '1.00' }] },
    }),
  },
  {
    method: 'post',
    path: '/payments/{id}/allocations/{allocationId}/reverse',
    access: 'payment.reverse',
    foreign: (t) => ({
      path: `/payments/${t.payment}/allocations/${t.allocation}/reverse`,
      body: { reason: 'No' },
    }),
  },
  {
    method: 'post',
    path: '/payments/{id}/void',
    access: 'payment.reverse',
    foreign: (t) => ({
      path: `/payments/${t.payment}/void`,
      body: { reason: 'No' },
    }),
  },

  { method: 'post', path: '/reconciliation/preview', access: 'bank.import' },
  { method: 'post', path: '/reconciliation/upload', access: 'bank.import' },
  { method: 'get', path: '/reconciliation', access: 'recon.manage' },
  { method: 'get', path: '/reconciliation/overview', access: 'recon.manage' },
  {
    method: 'get',
    path: '/reconciliation/transactions/{id}/candidates',
    access: 'recon.manage',
    foreign: (t) => ({
      path: `/reconciliation/transactions/${t.transaction}/candidates`,
    }),
  },
  {
    method: 'get',
    path: '/reconciliation/{id}',
    access: 'recon.manage',
    foreign: (t) => ({ path: `/reconciliation/${t.statement}` }),
  },
  {
    method: 'delete',
    path: '/reconciliation/{id}',
    access: 'bank.import',
    foreign: (t) => ({ path: `/reconciliation/${t.statement}` }),
  },
  {
    method: 'post',
    path: '/reconciliation/{id}/run',
    access: 'recon.manage',
    foreign: (t) => ({ path: `/reconciliation/${t.statement}/run` }),
  },
  {
    method: 'post',
    path: '/reconciliation/{id}/match',
    access: 'recon.manage',
    foreign: (t) => ({
      path: `/reconciliation/${t.statement}/match`,
      body: { bankTransactionId: t.transaction, paymentId: t.payment },
    }),
  },
  {
    method: 'post',
    path: '/reconciliation/{id}/confirm-exact',
    access: 'recon.manage',
    foreign: (t) => ({
      path: `/reconciliation/${t.statement}/confirm-exact`,
      body: { confirm: true },
    }),
  },
  {
    method: 'post',
    path: '/reconciliation/{id}/reject-match',
    access: 'recon.manage',
    foreign: (t) => ({
      path: `/reconciliation/${t.statement}/reject-match`,
      body: { matchId: t.match, reason: 'No' },
    }),
  },
  {
    method: 'post',
    path: '/reconciliation/matches/{matchId}/reverse',
    access: 'recon.manage',
    foreign: (t) => ({
      path: `/reconciliation/matches/${t.match}/reverse`,
      body: { reason: 'No' },
    }),
  },
  {
    method: 'post',
    path: '/reconciliation/transactions',
    access: 'bank.import',
  },
  {
    method: 'patch',
    path: '/reconciliation/transactions/{id}',
    access: 'bank.import',
    foreign: (t) => ({
      path: `/reconciliation/transactions/${t.transaction}`,
      body: { txnDate: '2026-12-18', direction: 'DEBIT', amount: '1.00' },
    }),
  },
  {
    method: 'delete',
    path: '/reconciliation/transactions/{id}',
    access: 'bank.import',
    foreign: (t) => ({ path: `/reconciliation/transactions/${t.transaction}` }),
  },
  {
    method: 'post',
    path: '/reconciliation/transactions/{id}/record-payment',
    access: 'payment.write',
    foreign: (t) => ({
      path: `/reconciliation/transactions/${t.transaction}/record-payment`,
      body: { vendorId: t.vendor },
    }),
  },

  {
    method: 'post',
    path: '/reconciliation/{id}/investigate',
    access: 'recon.manage',
    foreign: (t) => ({ path: `/reconciliation/${t.statement}/investigate` }),
  },
  {
    method: 'post',
    path: '/reconciliation/transactions/{id}/explanation/confirm',
    access: 'payment.write',
    foreign: (t) => ({
      path: `/reconciliation/transactions/${t.transaction}/explanation/confirm`,
      body: { proposalId: '0'.repeat(32) },
    }),
  },

  { method: 'get', path: '/reports', access: 'report.view' },
  {
    method: 'get',
    path: '/reports/{type}',
    access: 'report.view',
    foreign: at('/reports/invoices'),
  },

  { method: 'get', path: '/assistant/limits', access: 'invoice.upload' },
  { method: 'get', path: '/assistant/suggestions', access: 'invoice.upload' },
  { method: 'get', path: '/assistant/history', access: 'invoice.upload' },
  { method: 'delete', path: '/assistant/history', access: 'invoice.upload' },
  {
    method: 'post',
    path: '/assistant/chat',
    access: 'invoice.upload',
    foreign: (t) => ({
      path: '/assistant/chat',
      body: {
        message: 'What is the status of my files?',
        context: { invoiceIds: [t.invoice] },
      },
    }),
  },
  { method: 'post', path: '/assistant/runs', access: 'invoice.upload' },
  {
    method: 'post',
    path: '/assistant/actions/propose',
    access: 'invoice.upload',
    foreign: (t) => ({
      path: '/assistant/actions/propose',
      body: { action: 'submit', invoiceId: t.invoice },
    }),
  },
  {
    method: 'post',
    path: '/assistant/actions/confirm',
    access: 'invoice.upload',
  },
  {
    method: 'get',
    path: '/assistant/results',
    access: 'invoice.view',
    foreign: (t) => ({ path: `/assistant/results?invoiceIds=${t.invoice}` }),
  },
  {
    method: 'get',
    path: '/assistant/export',
    access: 'report.export',
    foreign: (t) => ({ path: `/assistant/export?invoiceIds=${t.invoice}` }),
  },
];
