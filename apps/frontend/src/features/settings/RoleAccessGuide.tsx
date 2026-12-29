import { StatusChip } from '@/components/app/StatusChip';
import type { Role } from '@/types/enums';
import { roleLabel } from '@/utils/role-label';

interface RoleAccess {
  role: Role;
  summary: string;
  can: readonly string[];
  cannot: readonly string[];
}

// Mirrors docs/21-role-permission-matrix.md. The API enforces these rules;
// this panel only explains them, so keep it in step with that document.
const ROLE_ACCESS: readonly RoleAccess[] = [
  {
    role: 'ADMIN',
    summary: 'Runs the organization and has full access.',
    can: [
      'Everything an Accountant and an Approver can do',
      'Add users, change roles and deactivate users',
      'Change organization settings',
      'Reopen approved invoices, deactivate or merge vendors, add invoice adjustments',
      'Approve invoices they submitted themselves (recorded in the audit log as an override)',
    ],
    cannot: ['Change their own role or deactivate their own account'],
  },
  {
    role: 'ACCOUNTANT',
    summary: 'Prepares invoices and handles the money side.',
    can: [
      'Upload, process and retry invoices; correct extracted data',
      'Submit invoices for approval',
      'Create and edit vendors',
      'Record payments and allocate them to invoices',
      'Import bank statements and confirm, reject or reverse matches',
      'View reports and export them',
    ],
    cannot: [
      'Approve or reject invoices',
      'Reopen approved invoices or add adjustments',
      'Manage users or organization settings',
      'Reverse a payment someone else recorded, or one from an earlier day',
    ],
  },
  {
    role: 'APPROVER',
    summary: 'Reviews submitted invoices and decides on them.',
    can: [
      'Approve or reject submitted invoices (a rejection needs a comment)',
      'View invoices, documents, vendors and the review queue',
      'View invoice, duplicate and tax reports without payment amounts',
    ],
    cannot: [
      'Upload, edit or submit invoices',
      'See or record payments, or use reconciliation',
      'Approve an invoice they submitted themselves',
      'Manage users or organization settings',
    ],
  },
];

export function RoleAccessGuide() {
  return (
    <section aria-labelledby="role-access-heading" className="space-y-3">
      <div>
        <h2 id="role-access-heading" className="text-base font-semibold">
          What each role can do
        </h2>
        <p className="text-sm text-muted-foreground">
          Choose the role that matches the person&apos;s job. Access is enforced on the server, so
          a hidden menu item cannot be bypassed.
        </p>
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        {ROLE_ACCESS.map(({ role, summary, can, cannot }) => (
          <article key={role} className="space-y-3 rounded-xl border bg-card p-4">
            <header className="space-y-1">
              <StatusChip tone="info" label={roleLabel(role)} />
              <p className="text-sm text-muted-foreground">{summary}</p>
            </header>
            <div>
              <h3 className="text-sm font-medium">Can</h3>
              <ul className="list-disc space-y-1 pl-5 text-sm">
                {can.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>
            <div>
              <h3 className="text-sm font-medium">Cannot</h3>
              <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
                {cannot.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
