import { useId, type ReactNode } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

/** A titled block of a detail page. The heading names the region for assistive technology. */
export function SectionCard({
  title,
  action,
  children,
}: {
  title: string;
  /** A control that belongs to the whole section, shown beside the title. */
  action?: ReactNode;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <Card aria-labelledby={id} role="region" className="gap-4 py-4">
      <CardHeader className="flex flex-row items-center justify-between gap-2">
        <CardTitle>
          <h2 id={id} className="text-base font-semibold">
            {title}
          </h2>
        </CardTitle>
        {action}
      </CardHeader>
      <CardContent className="space-y-2 text-sm">{children}</CardContent>
    </Card>
  );
}
