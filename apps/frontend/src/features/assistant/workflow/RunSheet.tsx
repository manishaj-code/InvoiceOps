/** Upload for a new run, or the files of the current one, beside the chat instead of in it. */
import type { ReactNode } from "react";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";

export type RunSheetMode = "new" | "files";

const TEXT: Record<RunSheetMode, { title: string; description: string }> = {
  new: {
    title: "Start a new run",
    description:
      "Choose the files. The chat starts fresh once they are uploaded; earlier invoices stay in InvoiceOps.",
  },
  files: {
    title: "Files of this run",
    description: "What was uploaded, and how each file is doing.",
  },
};

export function RunSheet({
  mode,
  onClose,
  children,
}: {
  /** Null keeps the sheet closed. */
  mode: RunSheetMode | null;
  onClose: () => void;
  children: ReactNode;
}) {
  const text = TEXT[mode ?? "files"];
  return (
    <Sheet open={mode !== null} onOpenChange={(open) => !open && onClose()}>
      <SheetContent
        side="left"
        className="w-full gap-0 overflow-y-auto sm:max-w-md"
      >
        <SheetHeader>
          <SheetTitle>{text.title}</SheetTitle>
          <SheetDescription>{text.description}</SheetDescription>
        </SheetHeader>
        <div className="px-4 pb-4">{children}</div>
      </SheetContent>
    </Sheet>
  );
}
