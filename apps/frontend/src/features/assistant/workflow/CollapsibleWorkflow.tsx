/** Lets the user hide the workflow to a narrow strip, to give the conversation the width. */
import { PanelLeftOpen, Play } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";
import { Button } from "@/components/ui/button";

export function CollapsibleWorkflow({
  hidden,
  onShow,
  onStartRun,
  children,
}: {
  hidden: boolean;
  onShow: () => void;
  onStartRun: () => void;
  /** The full panel. It stays mounted while hidden, so it comes back as it was left. */
  children: ReactNode;
}) {
  const show = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const wasHidden = useRef(hidden);

  // The button that was pressed goes away, so focus moves to the one that undoes it.
  useEffect(() => {
    if (wasHidden.current === hidden) return;
    wasHidden.current = hidden;
    if (hidden) show.current?.focus();
    else
      panel.current
        ?.querySelector<HTMLElement>('[aria-label="Hide workflow"]')
        ?.focus();
  }, [hidden]);

  return (
    <div className="relative min-w-0 workspace:overflow-y-auto workspace:p-px">
      {hidden && (
        <div className="flex gap-2 rounded-xl border bg-card p-2 lg:flex-col">
          <Button
            ref={show}
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Show workflow"
            title="Show workflow"
            onClick={onShow}
          >
            <PanelLeftOpen aria-hidden />
          </Button>
          <Button
            type="button"
            size="icon"
            aria-label="Start Run"
            title="Start Run"
            onClick={onStartRun}
          >
            <Play aria-hidden />
          </Button>
        </div>
      )}
      <div ref={panel} hidden={hidden}>
        {children}
      </div>
    </div>
  );
}
