import { ShieldAlert } from 'lucide-react';
import { Link } from 'react-router';
import { StatusScreen } from '@/components/StatusScreen';
import { Button } from '@/components/ui/button';

export function ForbiddenPage() {
  return (
    <StatusScreen
      icon={ShieldAlert}
      title="Access denied"
      message="Your current role does not have permission to view this page."
    >
      <Button asChild>
        <Link to="/">Go to dashboard</Link>
      </Button>
    </StatusScreen>
  );
}
