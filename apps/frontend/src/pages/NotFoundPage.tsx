import { FileQuestion } from 'lucide-react';
import { Link } from 'react-router';
import { StatusScreen } from '@/components/StatusScreen';
import { Button } from '@/components/ui/button';

export function NotFoundPage() {
  return (
    <StatusScreen
      icon={FileQuestion}
      tone="neutral"
      title="Page not found"
      message="The page or record you requested does not exist or has been moved."
    >
      <Button asChild>
        <Link to="/">Go to dashboard</Link>
      </Button>
    </StatusScreen>
  );
}
