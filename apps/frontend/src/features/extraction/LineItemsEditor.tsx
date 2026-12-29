import { zodResolver } from "@hookform/resolvers/zod";
import { Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { useFieldArray, useForm } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { Form } from "@/components/ui/form";
import { reportSaved, useCorrectInvoice } from "@/features/review/api";
import {
  isStaleWrite,
  StaleWriteNotice,
} from "@/features/review/StaleWriteNotice";
import { linesSchema, type LinesValues } from "@/features/review/field-schema";
import { TextField } from "@/components/TextField";
import type { ExtractedLine } from "@/types/extraction";
import type { Editing } from "./FieldEditor";

const COLUMNS = [
  ["description", "Description"],
  ["quantity", "Qty"],
  ["unit", "Unit"],
  ["unitPrice", "Unit price"],
  ["discount", "Discount"],
  ["taxRate", "Tax %"],
  ["taxAmount", "Tax"],
  ["lineTotal", "Line total"],
] as const;

type Line = LinesValues["lines"][number];

const emptyLine = (): Line => ({
  description: "",
  quantity: "",
  unit: "",
  unitPrice: "",
  discount: "",
  taxRate: "",
  taxAmount: "",
  lineTotal: "",
});

function toForm(line: ExtractedLine): Line {
  const values = emptyLine();
  for (const [key] of COLUMNS) values[key] = line[key] ?? "";
  return { ...values, lineId: line.id };
}

export function LineItemsEditor({
  editing,
  lineItems,
  onClose,
}: {
  editing: Editing;
  lineItems: ExtractedLine[];
  onClose: () => void;
}) {
  const [version] = useState(editing.version);
  const correct = useCorrectInvoice(editing.invoiceId);
  const form = useForm<LinesValues>({
    resolver: zodResolver(linesSchema),
    defaultValues: { lines: lineItems.map(toForm) },
  });
  const { fields, append, remove } = useFieldArray({
    control: form.control,
    name: "lines",
  });
  const stale = isStaleWrite(correct.error);

  const submit = form.handleSubmit(({ lines }) =>
    correct.mutate(
      {
        version,
        lineItems: lines.map(({ lineId, ...values }) => ({
          ...(lineId && { id: lineId }),
          description: values.description || null,
          quantity: values.quantity || null,
          unit: values.unit || null,
          unitPrice: values.unitPrice || null,
          discount: values.discount || null,
          taxRate: values.taxRate || null,
          taxAmount: values.taxAmount || null,
          lineTotal: values.lineTotal || null,
        })),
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
        aria-label="Edit line items"
        className="space-y-3"
        noValidate
        onSubmit={(event) => void submit(event)}
      >
        {fields.map((field, index) => (
          <fieldset key={field.id} className="space-y-2 rounded-lg border p-3">
            <legend className="px-1 text-sm font-semibold">
              Line {index + 1}
            </legend>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {COLUMNS.map(([key, label]) => (
                <div
                  key={key}
                  className={key === "description" ? "col-span-full" : ""}
                >
                  <TextField
                    control={form.control}
                    name={`lines.${index}.${key}`}
                    label={label}
                  />
                </div>
              ))}
            </div>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => remove(index)}
            >
              <Trash2 aria-hidden />
              Remove line {index + 1}
            </Button>
          </fieldset>
        ))}
        {stale && <StaleWriteNotice onClose={onClose} />}
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => append(emptyLine())}
          >
            <Plus aria-hidden />
            Add line
          </Button>
          <Button type="submit" size="sm" disabled={correct.isPending || stale}>
            Save lines
          </Button>
          <Button type="button" size="sm" variant="outline" onClick={onClose}>
            Cancel
          </Button>
        </div>
      </form>
    </Form>
  );
}
