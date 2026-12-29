import { Pencil } from "lucide-react";
import { useState, type ComponentProps } from "react";
import { Button } from "@/components/ui/button";
import type { Editing } from "./FieldEditor";
import { LineItemsEditor } from "./LineItemsEditor";
import { LineItemsTab } from "./LineItemsTab";

/** The line table, or the editor in its place. Failed rules are listed under Validation. */
export function LinesPanel({
  editing,
  ...table
}: ComponentProps<typeof LineItemsTab> & {
  editing: Editing | null;
}) {
  const [open, setOpen] = useState(false);
  const { lineItems } = table.extraction;

  if (open && editing) {
    return (
      <LineItemsEditor
        editing={editing}
        lineItems={lineItems}
        onClose={() => setOpen(false)}
      />
    );
  }
  return (
    <div className="space-y-2">
      <LineItemsTab {...table} />
      {editing && (
        <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
          <Pencil aria-hidden />
          Edit line items
        </Button>
      )}
    </div>
  );
}
