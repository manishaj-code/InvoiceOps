import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { Callout } from '@/components/app/Callout';
import { FormField } from '@/components/app/FormField';
import { FileDropZone } from '@/components/app/FileDropZone';
import { StatusChip } from '@/components/app/StatusChip';
import { StepIndicator } from '@/components/app/StepIndicator';
import { PageHeader } from '@/components/PageHeader';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useProfile } from '@/features/auth/auth-context';
import type { ColumnMapping, ImportedStatement, StatementPreview } from '@/types/reconciliation';
import { useImportStatement, usePreview, useRunMatching } from './api';
import { cleanMapping, mappingProblem } from './mapping';
import { MappingForm } from './MappingForm';
import { ParsedTable, RowErrors, SampleTable } from './PreviewTables';

const MAX_BYTES = 5 * 1024 * 1024;
const STEPS = ['Upload', 'Map columns', 'Check rows', 'Import'] as const;

function fileProblem(file: File): string | null {
  if (!file.name.toLowerCase().endsWith('.csv')) return 'Choose a .csv file.';
  if (file.size > MAX_BYTES) return 'The file is larger than 5 MB.';
  return null;
}

function ImportResult({ statement }: { statement: ImportedStatement }) {
  const navigate = useNavigate();
  const run = useRunMatching(statement.id);
  return (
    <section className="space-y-3">
      <Callout tone="success" title={`${statement.importedRows} rows imported`}>
        {statement.accountLabel ? `${statement.accountLabel} · ` : ''}
        {statement.fileName} · {statement.skippedRows} rows skipped
      </Callout>
      <RowErrors
        title={`Skipped rows (${statement.skipped.length})`}
        description="These rows were not imported"
        errors={statement.skipped}
      />
      <div className="flex gap-2">
        <Button asChild variant="outline">
          <Link to="/reconciliation">Back to reconciliation</Link>
        </Button>
        <Button
          disabled={run.isPending}
          onClick={() =>
            run.mutate(undefined, {
              onSuccess: () => void navigate(`/reconciliation/${statement.id}`),
            })
          }
        >
          {run.isPending ? 'Matching…' : 'Find matches'}
        </Button>
        <Button asChild variant="outline">
          <Link to={`/reconciliation/${statement.id}`}>View transactions</Link>
        </Button>
      </div>
    </section>
  );
}

export function ImportPage() {
  const { organization } = useProfile();
  const preview = usePreview();
  const upload = useImportStatement();
  const [file, setFile] = useState<File | null>(null);
  const [accountLabel, setAccountLabel] = useState('');
  const [mapping, setMapping] = useState<ColumnMapping>({});
  const [result, setResult] = useState<StatementPreview | null>(null);
  // What the shown rows were read with; importing needs it to be what is chosen now.
  const [checked, setChecked] = useState('');
  const [refused, setRefused] = useState<string | null>(null);

  const chosen = cleanMapping(mapping);
  const problem = mappingProblem(chosen);
  const current = JSON.stringify([chosen, accountLabel.trim()]);

  const choose = (next: File | null) => {
    setResult(null);
    setMapping({});
    upload.reset();
    const invalid = next && fileProblem(next);
    setRefused(invalid);
    setFile(invalid ? null : next);
    if (!next || invalid) return;
    preview.mutate(
      { file: next, accountLabel: accountLabel.trim() },
      {
        onSuccess: (data) => {
          const suggested = cleanMapping(data.suggestedMapping);
          setMapping(suggested);
          setResult(data);
          setChecked(
            data.validRows === null ? '' : JSON.stringify([suggested, accountLabel.trim()]),
          );
        },
      },
    );
  };

  const check = () => {
    if (!file || problem) return;
    preview.mutate(
      { file, mapping: chosen, accountLabel: accountLabel.trim() },
      {
        onSuccess: (data) => {
          setResult(data);
          setChecked(current);
        },
      },
    );
  };

  const upToDate = checked === current;
  const duplicate = result?.alreadyImportedStatementId;
  // Upload → Map columns (rows not read with the chosen mapping yet) → Import (rows checked).
  const step = upload.data ? STEPS.length : !result ? 0 : upToDate && result.validRows !== null ? 3 : 1;

  return (
    <div className="mx-auto w-full max-w-4xl space-y-5">
      <PageHeader
        title="Import bank statement"
        description="Upload a bank CSV, map its columns, check the rows, then import."
      />
      <StepIndicator label="Import steps" steps={STEPS} current={step} />
      {upload.data ? (
        <ImportResult statement={upload.data} />
      ) : (
        <>
          <section className="space-y-5 rounded-lg border bg-card p-6">
            {file ? (
              <div className="flex items-center justify-between gap-3 rounded-lg border bg-muted/40 px-4 py-3 text-sm">
                <span className="font-medium">{file.name}</span>
                <Button variant="outline" size="sm" onClick={() => choose(null)}>
                  Change file
                </Button>
              </div>
            ) : (
              <FileDropZone
                title="Drop bank statement CSV here, or click to browse"
                hint="CSV only · up to 5 MB · up to 10,000 rows"
                inputLabel="CSV file (up to 5 MB)"
                accept=".csv,text/csv"
                multiple={false}
                onFiles={(files) => choose(files[0] ?? null)}
              />
            )}
            <FormField
              id="account-label"
              label="Account name (optional)"
              hint="Shown on statement cards and matched payment records."
              className="max-w-md"
            >
              <Input
                id="account-label"
                maxLength={100}
                placeholder="For example HDFC Current account"
                value={accountLabel}
                onChange={(event) => setAccountLabel(event.target.value)}
              />
            </FormField>
            {!result && (
              <div className="border-t pt-4">
                <Button asChild variant="outline">
                  <Link to="/reconciliation">Cancel</Link>
                </Button>
              </div>
            )}
          </section>
          {refused && <Callout tone="danger">{refused}</Callout>}
          {preview.error && <Callout tone="danger">{preview.error.message}</Callout>}
          {preview.isPending && <p role="status">Reading the file…</p>}
          {result && (
            <>
              {duplicate && (
                <Callout tone="danger" title="This file has already been imported.">
                  <Link className="underline" to={`/reconciliation/${duplicate}`}>
                    View existing statement ›
                  </Link>
                </Callout>
              )}
              <h2 className="font-semibold">
                {result.fileName}: {result.rowCount} data rows
              </h2>
              <SampleTable preview={result} />
              <div>
                <h2 className="font-semibold">Map CSV columns</h2>
                <p className="text-sm text-muted-foreground">
                  Suggested columns are pre-filled from the header row.
                </p>
              </div>
              <MappingForm headers={result.headers} mapping={mapping} onChange={setMapping} />
              {problem && <p className="text-sm text-destructive">{problem}</p>}
              {upToDate && result.validRows !== null && (
                <>
                  <p role="status" className="text-sm font-medium">
                    {result.validRows} rows can be imported, {result.errorCount} cannot.
                  </p>
                  <div className="flex gap-2">
                    <StatusChip tone="success" label={`${result.validRows} valid`} />
                    <StatusChip
                      tone={result.errorCount ? 'warning' : 'neutral'}
                      label={`${result.errorCount} skipped`}
                    />
                  </div>
                  <RowErrors
                    title={`Skipped rows (${result.errors.length})`}
                    description="These rows will not be imported"
                    errors={result.errors}
                  />
                  {!chosen.currency && (
                    <Callout
                      tone="warning"
                      title={`No currency column: rows will be imported as ${chosen.defaultCurrency || organization.baseCurrency}`}
                    >
                      Rows only match payments in the same currency. If this statement is in another
                      one, enter it under “Currency if the file has none” and check the rows again.
                    </Callout>
                  )}
                  <h3 className="font-semibold">Ready to import ({result.validRows})</h3>
                  <p className="text-sm text-muted-foreground">
                    Showing first {result.parsed.length} rows
                  </p>
                  <ParsedTable preview={result} locale={organization.locale} />
                </>
              )}
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  disabled={Boolean(problem) || preview.isPending}
                  onClick={check}
                >
                  Check rows
                </Button>
                <Button
                  disabled={
                    !file ||
                    !upToDate ||
                    !result.validRows ||
                    Boolean(duplicate) ||
                    upload.isPending
                  }
                  onClick={() =>
                    file &&
                    upload.mutate({ file, mapping: chosen, accountLabel: accountLabel.trim() })
                  }
                >
                  {upload.isPending ? 'Importing…' : 'Import'}
                </Button>
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}

