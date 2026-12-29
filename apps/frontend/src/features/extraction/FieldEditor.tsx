import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { Form } from "@/components/ui/form";
import { reportSaved, useCorrectInvoice } from "@/features/review/api";
import {
  isStaleWrite,
  StaleWriteNotice,
} from "@/features/review/StaleWriteNotice";
import {
  correctionSchema,
  fieldKind,
  type CorrectionValues,
} from "@/features/review/field-schema";
import { TextField } from "@/components/TextField";
import { fieldLabel } from "./presentation";

export interface Editing {
  invoiceId: string;
  version: number;
}

export function FieldEditor({
  editing,
  fieldKey,
  currentValue,
  reasonRequired,
  onClose,
}: {
  editing: Editing;
  fieldKey: string;
  currentValue: string | null;
  reasonRequired: boolean;
  onClose: () => void;
}) {
  // The version the person saw when they started, not one fetched since.
  const [version] = useState(editing.version);
  const correct = useCorrectInvoice(editing.invoiceId);
  const form = useForm<CorrectionValues>({
    resolver: zodResolver(correctionSchema(fieldKey, reasonRequired)),
    defaultValues: { value: currentValue ?? "", reason: "" },
  });
  const label = fieldLabel(fieldKey);
  const stale = isStaleWrite(correct.error);
  const submit = form.handleSubmit(({ value, reason }) =>
    correct.mutate(
      {
        version,
        fields: [{ fieldKey, value: value || null, ...(reason && { reason }) }],
      },
      {
        onSuccess: (result) => {
          reportSaved(result);
          onClose();
        },
      },
    ),
  );

  return (
    <Form {...form}>
      <form
        aria-label={`Correct ${label}`}
        className="space-y-2"
        noValidate
        onSubmit={(event) => void submit(event)}
      >
        <TextField
          control={form.control}
          name="value"
          label={label}
          type={fieldKind(fieldKey) === "date" ? "date" : "text"}
          autoFocus
        />
        <TextField
          control={form.control}
          name="reason"
          label={reasonRequired ? "Reason (required)" : "Reason (optional)"}
        />
        {stale && <StaleWriteNotice onClose={onClose} />}
        <div className="flex gap-2">
          <Button type="submit" size="sm" disabled={correct.isPending || stale}>
            Save
          </Button>
          <Button type="button" size="sm" variant="outline" onClick={onClose}>
            Cancel
          </Button>
        </div>
      </form>
    </Form>
  );
}
