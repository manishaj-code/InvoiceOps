// AI Assistant in a real browser: drop an invoice (and a bank statement), watch the
// extraction, read the proposal, download the Excel file. Uses HCS-10190-two-pages.pdf,
// which no other spec uploads, so the 25-step demo keeps its own data.
// Run with `npm run test:e2e -- e2e/assistant.e2e.ts` (the runner starts its own stack).
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import ExcelJS from 'exceljs';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const PASSWORD = process.env.SEED_DEMO_PASSWORD || 'Demo#12345';
const INVOICE = 'HCS-10190-two-pages.pdf';
const MISSING =
  'Bank statement file missing, so you need to do reconciliation manually at your end.';
const invoiceFile = () => ({
  name: INVOICE,
  mimeType: 'application/pdf',
  buffer: readFileSync(join(__dirname, '..', 'demo', 'invoices', INVOICE)),
});

async function openAssistant(page: Page, role: 'accountant' | 'approver' = 'accountant') {
  await page.goto('/login');
  await page.getByLabel('Email').fill(`${role}@demo.invoiceops.test`);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).not.toHaveURL(/\/login/);
  await page.goto('/assistant');
}

async function downloadWorkbook(page: Page) {
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download Excel' }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/^invoiceops-assistant-\d{4}-\d{2}-\d{2}\.xlsx$/);
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile((await download.path()) as string);
  return workbook;
}

const answers = (page: Page) => page.getByRole('log', { name: 'Questions and answers' });

async function ask(page: Page, question: string) {
  await page.getByLabel('Ask the assistant').fill(question);
  await page.getByRole('button', { name: 'Send' }).click();
}

/** Serious and critical accessibility problems, the same bar as the accessibility spec. */
async function serious(page: Page, include?: string) {
  const builder = new AxeBuilder({ page }).withTags([
    'wcag2a',
    'wcag2aa',
    'wcag21a',
    'wcag21aa',
    'wcag22aa',
  ]);
  const { violations } = await (include ? builder.include(include) : builder).analyze();
  return violations
    .filter((v) => v.impact === 'serious' || v.impact === 'critical')
    .map((v) => `${v.id}: ${v.nodes.length} element(s)`);
}

const finished = (page: Page) =>
  expect(page.getByText(/Extraction finished:/)).toBeVisible({ timeout: 120_000 });

test.describe.serial('AI assistant', () => {
  test('without a bank statement: says so, and still gives the Excel file', async ({ page }) => {
    await openAssistant(page);
    await expect(page.getByRole('heading', { level: 1, name: 'AI Assistant' })).toBeVisible();
    await page.getByLabel('Choose invoices and bank statement').setInputFiles([invoiceFile()]);
    await expect(page.getByText(/No bank statement added/)).toBeVisible();
    await page.getByRole('button', { name: 'Start processing' }).click();

    await finished(page);
    await expect(page.getByText(MISSING)).toBeVisible();
    await expect(page.getByRole('link', { name: INVOICE }).first()).toBeVisible();
    await expect(page.getByText('HCS-10190').first()).toBeVisible();

    const workbook = await downloadWorkbook(page);
    expect(workbook.worksheets.map((s) => s.name)).toEqual([
      'Summary',
      'Invoices',
      'All fields',
      'Line items',
      'Validation issues',
      'Reconciliation',
    ]);
    expect(workbook.getWorksheet('Reconciliation')!.getCell('A1').value).toBe(MISSING);
    expect(workbook.getWorksheet('Invoices')!.getRow(2).getCell(3).value).toBe('HCS-10190');
    expect(workbook.getWorksheet('All fields')!.rowCount).toBeGreaterThan(5);

    // Submitting takes a confirmation: the card shows what will happen, and only then it does.
    await page.getByRole('button', { name: 'Submit for approval: HCS-10190' }).click();
    const card = answers(page).getByRole('region', { name: 'Submit for approval: HCS-10190' });
    await expect(card).toBeVisible();
    await expect(await serious(page)).toEqual([]);
    await page.screenshot({ path: join(__dirname, 'test-results', 'assistant-confirm.png') });
    await card.getByRole('button', { name: 'Confirm submission' }).click();
    await expect(card.getByText('Submitted for approval.')).toBeVisible();
    await expect(page.getByText('Already submitted for approval')).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Submit for approval: HCS-10190' }),
    ).toHaveCount(0);
  });

  test('with a bank statement: proposes a match and changes nothing', async ({ page }) => {
    await openAssistant(page);
    const statement = {
      name: 'assistant-statement.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from(
        [
          'Date,Description,Reference,Debit,Credit,Currency',
          '2026-12-20,Payment HCS-10190 Harbor Cloud Services,REF-AST-1,1674.00,,USD',
          '2026-12-21,Office rent,REF-AST-2,900.00,,USD',
        ].join('\n'),
      ),
    };
    await page.getByLabel('Choose invoices and bank statement').setInputFiles([invoiceFile(), statement]);
    await page.getByRole('button', { name: 'Start processing' }).click();

    await finished(page);
    await expect(page.getByText(/Imported the bank statement|imported before/)).toBeVisible();
    await expect(
      page
        .getByRole('list', { name: 'Extracted invoices and their reconciliation proposal' })
        .getByText('Exact match'),
    ).toBeVisible();
    await expect(page.getByText(/nothing was confirmed or paid/)).toBeVisible();
    await expect(page.getByText(MISSING)).toHaveCount(0);

    const workbook = await downloadWorkbook(page);
    expect(workbook.getWorksheet('Reconciliation')!.getRow(2).getCell(6).value).toBe('Exact match');
    expect(workbook.getWorksheet('Bank debits')!.rowCount).toBe(3);

    // Matching runs only after a confirmation card, and nothing is confirmed by it.
    await page.getByRole('button', { name: 'Handle bank rows' }).click();
    await expect(answers(page).getByRole('region', { name: 'Bank rows to handle' })).toBeVisible();
    await answers(page).getByRole('button', { name: 'Find matches' }).click();
    const card = answers(page).getByRole('region', { name: 'Find matches' });
    await expect(card.getByText('Nothing is confirmed.')).toBeVisible();
    await card.getByRole('button', { name: 'Confirm' }).click();
    await expect(card.getByText('Matches searched.')).toBeVisible();
    await expect(await serious(page)).toEqual([]);
    for (const [width, height] of [
      [390, 844],
      [768, 1024],
      [1366, 800],
    ]) {
      await page.setViewportSize({ width, height });
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow, `page scrolls sideways at ${width}px`).toBeLessThanOrEqual(0);
      await card.scrollIntoViewIfNeeded();
      await page.screenshot({ path: join(__dirname, 'test-results', `assistant-bank-${width}.png`) });
    }

    // Bank questions: totals of money out, then "that payment" for one of the rows.
    await page.setViewportSize({ width: 390, height: 844 });
    await ask(page, 'What is the total outgoing amount in the uploaded statement?');
    const rows = answers(page)
      .getByRole('region', { name: /matching bank transaction/ })
      .last();
    await expect(rows.getByRole('list', { name: 'Totals of the matching rows' })).toContainText(
      '$2,574.00',
    );
    await expect(await serious(page)).toEqual([]);
    await rows.screenshot({ path: join(__dirname, 'test-results', 'assistant-bank-search.png') });
    await rows.getByRole('button', { name: /Show the row of 2026-12-21/ }).click();
    await expect(answers(page).getByText(/USD 900\.00 paid out, reference REF-AST-2/)).toBeVisible();
    await ask(page, 'Find transactions with the same payment reference');
    await expect(
      answers(page).getByRole('region', { name: '1 matching bank transaction' }),
    ).toBeVisible();
    await ask(page, 'Show the reconciliation history');
    await expect(answers(page).getByText(/No match has been confirmed/)).toBeVisible();

    // Phase 14E: the row beside an approved invoice, a confirmed payment, then an unmatch.
    await ask(page, 'Reconcile this transaction with CL-7810');
    const comparison = answers(page).getByRole('region', { name: 'Comparison' });
    await expect(comparison.getByRole('article', { name: 'Invoice CL-7810' })).toContainText(
      'Proposed allocation',
    );
    await expect(await serious(page)).toEqual([]);
    const sideways = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(sideways, 'the comparison scrolls sideways at 390px').toBeLessThanOrEqual(0);
    // Nor inside itself: every amount must be readable on a phone.
    const clipped = await comparison.evaluate(
      (root) =>
        [...root.querySelectorAll('dd')].filter(
          (cell) => cell.getBoundingClientRect().right > root.getBoundingClientRect().right,
        ).length,
    );
    expect(clipped, 'amounts cut off in the comparison').toBe(0);
    await comparison.screenshot({
      path: join(__dirname, 'test-results', 'assistant-comparison.png'),
    });
    await comparison.getByRole('button', { name: 'Record payment for CL-7810' }).click();
    const record = answers(page).getByRole('region', { name: 'Record payment' });
    await record.getByRole('button', { name: 'Confirm' }).click();
    await expect(record.getByText(/CL-7810 is partly paid, 80\.00 USD outstanding/)).toBeVisible();

    await ask(page, 'Unmatch this transaction');
    await answers(page).getByRole('button', { name: /^Unmatch PAY-/ }).click();
    const unmatch = answers(page).getByRole('region', { name: 'Unmatch', exact: true });
    await unmatch.getByLabel('Why is this match being reversed?').fill('Recorded by mistake');
    await unmatch.getByRole('button', { name: 'Confirm' }).click();
    await expect(unmatch.getByText(/Match reversed/)).toBeVisible();
    await page.setViewportSize({ width: 1366, height: 800 });

    // Proposals only: the statement still has every row open in Reconciliation.
    await page
      .getByRole('region', { name: 'Extracted details' })
      .getByRole('link', { name: 'Open in Reconciliation' })
      .click();
    await expect(page).toHaveURL(/\/reconciliation\//);
    // The next screen loads on demand: the chat stays on the page until it has.
    await expect(answers(page)).toHaveCount(0);
    await expect(page.getByText('Office rent')).toBeVisible();
  });

  test('files added to a started chat come back as turns with what was read', async ({ page }) => {
    await openAssistant(page);
    await page.getByLabel('Choose invoices and bank statement').setInputFiles([invoiceFile()]);
    await page.getByRole('button', { name: 'Start processing' }).click();
    await finished(page);

    const attach = page.getByLabel('Attach invoices or a bank statement');
    const add = page.getByRole('button', { name: 'Add to chat' });
    // A statement on its own, with a row that names the invoice already in the chat.
    await attach.setInputFiles([
      {
        name: 'added-later.csv',
        mimeType: 'text/csv',
        buffer: Buffer.from(
          'Date,Description,Reference,Debit,Credit,Currency\n2026-12-22,Payment HCS-10190,REF-AST-9,1674.00,,USD',
        ),
      },
    ]);
    await add.click();
    await expect(add).toHaveCount(0, { timeout: 120_000 });
    await expect(answers(page).getByText('Import the bank statement added-later.csv.')).toBeVisible();
    await expect(answers(page).getByText(/Reconciliation proposal:/)).toBeVisible();

    // The same invoice again: processed like any other, and said to be a duplicate. The first
    // upload may already be a duplicate of another test's, so the new turn is what is counted.
    const warnings = answers(page).getByText(/flagged as a possible duplicate/);
    const before = await warnings.count();
    await attach.setInputFiles([invoiceFile()]);
    await add.click();
    // The tray empties once this upload is stored, and its own turn then reports the extraction.
    await expect(add).toHaveCount(0, { timeout: 120_000 });
    await expect(warnings).toHaveCount(before + 1);
    await expect(answers(page).getByText(/Extraction finished:/)).toHaveCount(2, {
      timeout: 120_000,
    });
    const extracted = answers(page).getByRole('region', { name: 'Extracted details' }).last();
    await extracted.getByText('Extracted fields and line items').click();
    await expect(extracted.getByText('Invoice number', { exact: false }).first()).toBeVisible();
    await expect(await serious(page)).toEqual([]);
    for (const [width, height] of [
      [390, 844],
      [1366, 800],
    ]) {
      await page.setViewportSize({ width, height });
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow, `page scrolls sideways at ${width}px`).toBeLessThanOrEqual(0);
      await extracted.scrollIntoViewIfNeeded();
      await page.screenshot({ path: join(__dirname, 'test-results', `assistant-added-${width}.png`) });
    }
    await extracted.getByRole('button', { name: /^Compare duplicates of/ }).click();
    await expect(
      answers(page).getByRole('region', { name: 'Possible duplicates' }),
    ).toBeVisible();
  });

  test('a refresh keeps the run, a new run starts clean', async ({ page }) => {
    await openAssistant(page);
    await page.getByLabel('Choose invoices and bank statement').setInputFiles([invoiceFile()]);
    await page.getByRole('button', { name: 'Start processing' }).click();
    await finished(page);
    await ask(page, 'How is the match rate calculated?');
    await expect(answers(page).getByRole('region', { name: 'Match rate' })).toBeVisible();
    // Phase 14D figures, read from the records of this run's database.
    await ask(page, 'What amount is pending reconciliation?');
    await expect(answers(page).getByRole('region', { name: 'Pending reconciliation' })).toBeVisible();
    await ask(page, 'What is our monthly invoice volume?');
    await expect(answers(page).getByRole('region', { name: 'Monthly invoice volume' })).toBeVisible();

    await page.reload();
    await expect(page.getByText(MISSING)).toBeVisible();
    // The chat is kept in this tab, so the answer survives the refresh too.
    await expect(answers(page).getByRole('region', { name: 'Match rate' })).toBeVisible();

    // The results table scrolls inside its own box; the page itself must not scroll sideways.
    for (const [width, height] of [
      [390, 844],
      [768, 1024],
    ]) {
      await page.setViewportSize({ width, height });
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow, `page scrolls sideways at ${width}px`).toBeLessThanOrEqual(0);
    }
    await page.setViewportSize({ width: 1366, height: 800 });

    // Phase 14G: on a desktop window the page does not scroll, the panels do, and the
    // message box stays in view under a long conversation.
    const downwards = () =>
      page.evaluate(
        () => document.documentElement.scrollHeight - document.documentElement.clientHeight,
      );
    expect(await downwards(), 'the workspace scrolls the page').toBeLessThanOrEqual(0);
    const box = page.getByLabel('Ask the assistant');
    await expect(box).toBeInViewport();
    await box.fill('Show all');
    await box.press('Shift+Enter');
    await box.pressSequentially('invoices');
    await expect(box).toHaveValue('Show all\ninvoices');
    await box.press('Enter');
    await expect(answers(page).getByRole('region', { name: /matching invoice/ })).toBeVisible();
    await expect(box).toBeFocused();
    await expect(box).toBeInViewport();
    await expect(page.getByRole('region', { name: 'Selected in this chat' })).toBeVisible();
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    await answers(page).getByRole('button', { name: 'Copy answer' }).last().click();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('/invoices/');
    expect(await downwards(), 'the workspace scrolls the page').toBeLessThanOrEqual(0);
    await expect(await serious(page)).toEqual([]);
    await page.screenshot({ path: join(__dirname, 'test-results', 'assistant-workspace.png') });

    await page.getByRole('button', { name: 'Start a new run' }).click();
    await expect(page.getByText('Drop invoices and the bank statement here')).toBeVisible();
  });

  test('answers questions with AWS off: status, definitions, download, preview, clear, remove', async ({
    page,
  }) => {
    test.skip(process.env.E2E_PIPELINE === 'fake-live', 'this one is about the built-in rules');
    await openAssistant(page);
    // The screen says how questions are read; with AWS off no language model is involved.
    await expect(page.getByText('built-in rules (no language model in use)')).toBeVisible();
    await page.getByLabel('Choose invoices and bank statement').setInputFiles([invoiceFile()]);
    await page.getByRole('button', { name: 'Start processing' }).click();
    await finished(page);

    const files = page.getByRole('list', { name: 'Uploaded files' });
    await ask(page, 'What is the status of my files?');
    const status = answers(page).getByRole('region', { name: 'Status of the uploaded files' });
    await expect(status).toBeVisible();
    await expect(status.getByText(INVOICE)).toBeVisible();
    await expect(status.getByText(MISSING)).toBeVisible();
    await expect(answers(page).getByText('Question read by the built-in rules').first()).toBeVisible();

    await ask(page, 'Explain the difference between paid and reconciled');
    await expect(
      answers(page).getByRole('region', { name: 'Paid versus reconciled' }),
    ).toBeVisible();

    // Something it cannot do is refused in words, and nothing about the invoice changes.
    const before = await files.textContent();
    await ask(page, 'Delete this invoice now');
    await expect(
      answers(page).getByText('I could not turn that question into a lookup there.'),
    ).toBeVisible();
    // An accountant asking to approve is told why not, on the invoice card.
    await ask(page, 'Approve this invoice now');
    await expect(answers(page).getByText(/cannot be approved: Your role/)).toBeVisible();
    expect(await files.textContent()).toBe(before);

    // A figure comes with its scope and definition, and a follow-up changes only the period.
    await ask(page, 'How many invoices do we have?');
    const totals = answers(page).getByRole('region', { name: 'Invoice totals' });
    await expect(totals.first()).toContainText('all records of your organization');
    await ask(page, 'and this year?');
    await expect(totals.last()).toContainText('Period: This year');
    await expect(page.getByText(/Reporting period: This year/)).toBeVisible();

    // A search applies what was asked (state, then payment), and "it" follows the answer.
    await ask(page, 'How many invoices are rejected?');
    const rejected = answers(page).getByRole('region', { name: /matching invoice/ }).last();
    await expect(rejected.getByRole('list', { name: 'Filters applied' })).toContainText(
      'State: Rejected',
    );
    await ask(page, 'Show all invoices');
    const all = answers(page).getByRole('region', { name: /matching invoice/ }).last();
    await all.getByRole('button', { name: 'Next page' }).click();
    await expect(
      answers(page).getByRole('region', { name: /matching invoice/ }).last(),
    ).toContainText(/Page 2 of \d+/);
    await ask(page, 'Show invoice HCS-10190');
    await ask(page, 'What is its payment status?');
    // The follow-up is answered on the detail card of that invoice, with its document.
    const detail = answers(page).getByRole('region', { name: 'Details of HCS-10190' }).last();
    await expect(detail).toContainText('HCS-10190 is unpaid.');
    await expect(detail).toContainText('Payment: not payable until approved');
    await expect(detail.getByRole('link', { name: 'Open review of HCS-10190' })).toHaveCount(1);
    await expect(await serious(page)).toEqual([]);
    await detail.getByRole('button', { name: 'View document' }).click();
    const viewer = page.getByRole('dialog');
    await expect(viewer.getByRole('tab', { name: 'Document' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await page.keyboard.press('Escape');
    await expect(viewer).toHaveCount(0);
    // The same file was uploaded before, so the two are shown next to each other.
    await ask(page, 'Are there any duplicates?');
    await expect(
      answers(page).getByRole('region', { name: 'Possible duplicates' }),
    ).toBeVisible();
    await expect(await serious(page)).toEqual([]);
    for (const [width, height] of [
      [390, 844],
      [768, 1024],
    ]) {
      await page.setViewportSize({ width, height });
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow, `page scrolls sideways at ${width}px`).toBeLessThanOrEqual(0);
      await page.screenshot({ path: join(__dirname, 'test-results', `assistant-${width}.png`) });
    }
    await page.setViewportSize({ width: 1366, height: 800 });
    await page.screenshot({ path: join(__dirname, 'test-results', 'assistant-1366.png') });

    // The Excel file can be asked for in the chat.
    await ask(page, 'Download the Excel file');
    await expect(
      answers(page).getByText('The Excel file with every extracted detail of this upload is ready.'),
    ).toBeVisible();
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      answers(page).getByRole('button', { name: 'Download Excel' }).last().click(),
    ]);
    expect(download.suggestedFilename()).toMatch(/\.xlsx$/);

    // Preview shows what was read, and the screen has no serious accessibility problem.
    await page.getByRole('button', { name: /Preview/ }).click();
    const sheet = page.getByRole('dialog');
    await expect(sheet.getByRole('tab', { name: 'Extracted details' })).toBeVisible();
    await expect(sheet.getByText('HCS-10190').first()).toBeVisible();
    await expect(await serious(page, '[role=dialog]')).toEqual([]);
    await page.keyboard.press('Escape');
    await expect(sheet).toHaveCount(0);
    await expect(await serious(page)).toEqual([]);

    // Clear chat removes the questions and answers, not the files or the invoice.
    await page.getByRole('button', { name: /Clear chat/ }).click();
    await page.getByRole('button', { name: 'Clear chat and history' }).click();
    await expect(answers(page).getByRole('region')).toHaveCount(0);
    await expect(files).toContainText(INVOICE);

    // Remove from chat takes the file out of this chat; the invoice stays in InvoiceOps.
    await page.getByRole('button', { name: `Remove from chat ${INVOICE}` }).click();
    await expect(page.getByText('Drop invoices and the bank statement here')).toBeVisible();
    await page.goto('/invoices');
    await expect(page.getByText(/HCS-10190/).first()).toBeVisible();
  });

  test('with AWS on (a stand-in): questions are read by the language model', async ({ page }) => {
    test.skip(process.env.E2E_PIPELINE !== 'fake-live', 'needs E2E_PIPELINE=fake-live');
    await openAssistant(page);
    await expect(page.getByText('Questions are read by the language model.')).toBeVisible();
    await page.getByLabel('Choose invoices and bank statement').setInputFiles([invoiceFile()]);
    await page.getByRole('button', { name: 'Start processing' }).click();
    await finished(page);

    await ask(page, 'What is the status of my files?');
    await expect(
      answers(page).getByRole('region', { name: 'Status of the uploaded files' }),
    ).toBeVisible();
    await expect(answers(page).getByText('Question read by the language model')).toBeVisible();
    // A reply that names no intent gets the help card, and nothing else happens.
    await ask(page, 'Delete this invoice now');
    await expect(
      answers(page).getByText('I could not turn that question into a lookup there.'),
    ).toBeVisible();
    await expect(await serious(page)).toEqual([]);
  });

  test('an approver cannot reach the assistant', async ({ page }) => {
    await openAssistant(page, 'approver');
    await expect(page.getByRole('heading', { level: 1, name: 'Access denied' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'AI Assistant' })).toHaveCount(0);
  });
});
