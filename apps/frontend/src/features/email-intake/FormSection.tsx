import { useId, type ReactNode } from 'react';

/** A group of related fields: its explanation beside them from 1280 px, above them below. */
export function FormSection({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <div
      role="group"
      aria-labelledby={id}
      className="grid gap-3 p-4 sm:p-5 xl:grid-cols-[14rem_minmax(0,1fr)] xl:gap-8"
    >
      <div>
        <h3 id={id} className="text-sm font-semibold">
          {title}
        </h3>
        <p className="text-sm text-muted-foreground">{description}</p>
      </div>
      <div className="grid items-start gap-4 sm:grid-cols-2">{children}</div>
    </div>
  );
}
