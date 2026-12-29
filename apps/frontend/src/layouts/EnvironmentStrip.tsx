import { FlaskConical } from 'lucide-react';
import { useProfile } from '@/features/auth/auth-context';
import { AiModeBanner } from '@/features/extraction/AiModeBanner';

/**
 * Demo labelling (docs/19): shown whenever the organization or the AI adapter is a demo.
 * It cannot be dismissed, so a demo is never mistaken for live data.
 */
export function EnvironmentStrip() {
  const { organization } = useProfile();
  return (
    <>
      {organization.isDemo && (
        <p
          role="note"
          className="flex items-center gap-2 border-b bg-warning-soft px-4 py-1.5 text-xs font-medium text-warning-ink lg:px-6"
        >
          <FlaskConical className="size-3.5 shrink-0" aria-hidden="true" />
          <span>
            <strong>Demo data</strong> – fictional organization, vendors and amounts.
          </span>
        </p>
      )}
      <AiModeBanner />
    </>
  );
}
