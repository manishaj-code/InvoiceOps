import { useBreadcrumbLabel } from '@/layouts/breadcrumb-label';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { toast } from 'sonner';
import { Callout } from '@/components/app/Callout';
import { FactList } from '@/components/app/FactList';
import { SectionCard } from '@/components/app/SectionCard';
import { StatusChip } from '@/components/app/StatusChip';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { PageHeader } from '@/components/PageHeader';
import { ErrorState } from '@/components/QueryState';
import { DetailSkeleton } from '@/components/app/skeletons';
import { Button } from '@/components/ui/button';
import { usePermission, useProfile } from '@/features/auth/auth-context';
import type { VendorDetail } from '@/types/vendors';
import { useDeactivateVendor, useVendor } from './api';
import { MergeVendorDialog } from './MergeVendorDialog';
import { VendorFormDialog } from './VendorFormDialog';
import { VendorInvoices, VendorPayments, VendorTotalsCards } from './VendorHistory';

const DETAILS = [
  ['Address', 'address'],
  ['Email', 'email'],
  ['Phone', 'phone'],
  ['GSTIN', 'gstin'],
  ['Tax registration number', 'taxRegNo'],
  ['Currency', 'currency'],
] as const;

function VendorView({ vendor }: { vendor: VendorDetail }) {
  const { organization } = useProfile();
  const navigate = useNavigate();
  const mayWrite = usePermission('vendor.write');
  const mayAdminister = usePermission('vendor.admin');
  const maySeePayments = usePermission('payment.view');
  const deactivate = useDeactivateVendor(vendor.id);
  const [dialog, setDialog] = useState<'edit' | 'deactivate' | 'merge' | null>(null);
  const close = () => setDialog(null);
  const merged = vendor.mergedIntoId !== null;

  return (
    <div className="space-y-4">
      <Link to="/vendors" className="text-sm text-primary hover:underline">
        Back to vendors
      </Link>
      <PageHeader title={vendor.name}>
        <div className="flex flex-wrap gap-2">
          {!merged && mayWrite && (
            <Button variant="outline" onClick={() => setDialog('edit')}>
              Edit
            </Button>
          )}
          {!merged && mayAdminister && vendor.isActive && (
            <Button variant="outline" onClick={() => setDialog('deactivate')}>
              Deactivate
            </Button>
          )}
          {!merged && mayAdminister && (
            <Button variant="outline" onClick={() => setDialog('merge')}>
              Merge
            </Button>
          )}
        </div>
      </PageHeader>
      {merged ? (
        <Callout tone="info">
          This vendor was merged into{' '}
          <Link to={`/vendors/${vendor.mergedIntoId}`} className="text-primary hover:underline">
            another vendor
          </Link>
          .
        </Callout>
      ) : (
        !vendor.isActive && <StatusChip tone="neutral" label="Inactive" />
      )}
      <FactList
        columns={2}
        label="Vendor details"
        facts={DETAILS.map(([label, key]) => ({ label, value: vendor[key] ?? '—' }))}
      />
      <SectionCard title="Totals">
        <VendorTotalsCards totals={vendor.totals} locale={organization.locale} />
      </SectionCard>
      <SectionCard title={`Invoice history (${vendor.invoiceCount} not rejected)`}>
        <VendorInvoices vendorId={vendor.id} locale={organization.locale} />
      </SectionCard>
      {maySeePayments && (
        <SectionCard title="Payment history">
          <VendorPayments vendorId={vendor.id} locale={organization.locale} />
        </SectionCard>
      )}
      <VendorFormDialog open={dialog === 'edit'} vendor={vendor} onClose={close} />
      <ConfirmDialog
        open={dialog === 'deactivate'}
        title="Deactivate vendor"
        description="It is no longer suggested or linked to invoices. History and balances stay. There is no way to reactivate it."
        confirmLabel="Deactivate vendor"
        pending={deactivate.isPending}
        onClose={close}
        onConfirm={() =>
          deactivate.mutate(undefined, {
            onSuccess: () => {
              toast.success('Vendor deactivated');
              close();
            },
          })
        }
      />
      <MergeVendorDialog
        vendor={vendor}
        open={dialog === 'merge'}
        onClose={close}
        onMerged={(intoId) => void navigate(`/vendors/${intoId}`)}
      />
    </div>
  );
}

export function VendorDetailPage() {
  const { vendorId = '' } = useParams();
  const { data, error, refetch } = useVendor(vendorId);
  useBreadcrumbLabel(data?.name);

  if (data) return <VendorView key={data.id} vendor={data} />;
  if (error) return <ErrorState error={error} onRetry={() => void refetch()} />;
  return <DetailSkeleton label="Loading vendor" />;
}
