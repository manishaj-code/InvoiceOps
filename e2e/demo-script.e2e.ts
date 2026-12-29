// TC-E2E-01: the 25-step client demo (docs/27) on the demo AI adapter.
// Steps are numbered as in the demo script. Run with `npm run test:e2e`.
import { expect, test, type Browser, type Page } from '@playwright/test';
import { join } from 'node:path';
import { PAYMENTS } from '../database/seed/banking';

const DEMO = join(__dirname, '..', 'demo');
const PASSWORD = process.env.SEED_DEMO_PASSWORD || 'Demo#12345';
const API = process.env.E2E_API ?? 'http://localhost:3000/api';
const TOKEN_KEY = 'invoiceops.accessToken';

async function signIn(browser: Browser, who: 'accountant' | 'approver'): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await page.goto('/login');
  await page.getByLabel('Email').fill(`${who}@demo.invoiceops.test`);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).not.toHaveURL(/\/login/);
  return page;
}

const tokenOf = (page: Page) => page.evaluate((key) => sessionStorage.getItem(key), TOKEN_KEY);

/** Uploads one demo PDF on the upload screen and opens the invoice it created. */
async function uploadAndOpen(page: Page, file: string): Promise<string> {
  await page.goto('/invoices/upload');
  await page.locator('input[type=file]').setInputFiles(join(DEMO, 'invoices', file));
  await page.getByRole('link', { name: 'View invoice' }).first().click();
  await expect(page).toHaveURL(/\/invoices\/[0-9a-f-]{36}$/);
  return page.url().split('/').pop() as string;
}

async function waitForReview(page: Page): Promise<void> {
  // Processing runs in the background worker; the page polls until it ends.
  await expect(page.getByText('Needs review').first()).toBeVisible({ timeout: 120_000 });
}

test.describe.serial('25-step demo', () => {
  let accountant: Page;
  let approver: Page;
  let sumId = '';
  let cedarId = '';

  test.beforeAll(async ({ browser }) => {
    accountant = await signIn(browser, 'accountant');
    approver = await signIn(browser, 'approver');
  });
  // The default failure screenshot is of the unused fixture page; keep the real ones.
  test.afterEach(async ({}, testInfo) => {
    if (testInfo.status === testInfo.expectedStatus) return;
    for (const [name, page] of [['accountant', accountant], ['approver', approver]] as const) {
      await testInfo.attach(`${name}.png`, { body: await page.screenshot(), contentType: 'image/png' });
    }
  });
  test.afterAll(async () => {
    await accountant?.context().close();
    await approver?.context().close();
  });

  test('1-2 sign in as the Accountant and see the dashboard with the demo flag', async () => {
    await accountant.goto('/');
    await expect(accountant.getByRole('heading', { name: 'Dashboard' })).toBeVisible();
    await expect(accountant.getByRole('list', { name: 'Key figures' })).toBeVisible();
    await expect(accountant.getByText('Demo data')).toBeVisible();
    await expect(accountant.getByText('Demo AI adapter – not live AWS')).toBeVisible();
  });

  test('3-5 upload SUM-2026-00432.pdf, private storage, processing status', async ({ browser }) => {
    sumId = await uploadAndOpen(accountant, 'SUM-2026-00432.pdf');
    // 4: the document is served only through the authorised endpoint.
    const anonymous = await browser.newContext();
    const denied = await anonymous.request.get(`${API}/invoices/${sumId}/document`);
    expect(denied.status()).toBe(401);
    await anonymous.close();
    const token = await tokenOf(accountant);
    expect(token).toBeTruthy();
    const ok = await accountant.request.get(`${API}/invoices/${sumId}/document`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(ok.status()).toBe(200);
    expect(ok.headers()['content-type']).toContain('pdf');
    // 5: the timeline is shown, and the demo adapter is labelled as such.
    await expect(accountant.getByRole('heading', { name: 'Processing status' })).toBeVisible();
    await expect(accountant.getByText('Demo AI adapter – not live AWS').first()).toBeVisible();
    await waitForReview(accountant);
  });

  test('6-11 extracted fields, Bedrock panel, line items, confidence, source highlight, validation', async () => {
    await expect(accountant.getByText('SUM-2026-00432').first()).toBeVisible();
    // 7: normalisation details
    await accountant.locator('summary', { hasText: 'Normalization applied' }).click();
    await expect(accountant.getByText('Prompt version')).toBeVisible();
    await expect(accountant.getByText('demo-rules')).toBeVisible();
    // 8: line items
    await accountant.getByRole('tab', { name: /line items/i }).click();
    await expect(accountant.getByText('Laptop docking stations')).toBeVisible();
    // 9: confidence
    await accountant.getByRole('tab', { name: /confidence/i }).click();
    await expect(accountant.getByLabel('Score distribution')).toBeVisible();
    // 10: clicking a field shows where it is on the page
    await accountant.getByRole('tab', { name: /extracted fields/i }).click();
    await accountant.getByRole('button', { name: 'Show source of Invoice number' }).click();
    await expect(accountant.getByRole('button', { name: 'Source of Invoice number', exact: true })).toHaveAttribute(
      'data-active',
      'true',
    );
    // 11: validation results
    await accountant.getByRole('tab', { name: /validation/i }).click();
    await expect(accountant.getByText(/tax|total|sum/i).first()).toBeVisible();
  });

  // R5: the document stays in view while the data column scrolls; one column below 1280 px.
  test('layout: the viewer stays in view at 1366 and 1280 px; one column at 800 px', async () => {
    const page = accountant;
    await page.goto(`/invoices/${sumId}`);
    const viewer = page.getByRole('region', { name: 'Document viewer' });
    const tabs = page.getByRole('tablist');
    await expect(viewer).toBeVisible();
    try {
      for (const width of [1366, 1280]) {
        await page.setViewportSize({ width, height: 800 });
        await expect(viewer).toBeVisible();
        const tabsBefore = (await tabs.boundingBox())!.y;
        await page.mouse.move(width - 200, 400);
        await page.mouse.wheel(0, 700);
        // The data column moved up, while the viewer's top stayed where it was pinned.
        await expect.poll(async () => (await tabs.boundingBox())!.y).toBeLessThan(tabsBefore);
        const box = (await viewer.boundingBox())!;
        expect(box.y, `viewer top at ${width} px`).toBeGreaterThanOrEqual(0);
        expect(box.y, `viewer top at ${width} px`).toBeLessThan(150);
        await expect(viewer).toBeInViewport();
        await page.mouse.wheel(0, -2000);
      }

      await page.setViewportSize({ width: 800, height: 900 });
      const group = page.getByRole('group', { name: 'Detail view' });
      await expect(group).toBeVisible();
      await expect(viewer).toBeHidden();
      await group.getByRole('button', { name: 'Document' }).click();
      await expect(viewer).toBeVisible();
      await group.getByRole('button', { name: 'Data' }).click();
      await expect(tabs).toBeVisible();
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow).toBeLessThanOrEqual(0);
    } finally {
      await page.setViewportSize({ width: 1366, height: 800 });
    }
  });

  test('12 a re-scan of the same invoice is flagged as a duplicate with reasons', async () => {
    await uploadAndOpen(accountant, 'SUM-2026-00432-rescan.pdf');
    await waitForReview(accountant);
    await accountant.getByRole('tab', { name: /duplicates/i }).click();
    await expect(accountant.getByRole('list', { name: 'Reasons' }).first()).toBeVisible();
  });

  test('13-14 correct the wrong total, see it validate, submit for approval', async () => {
    cedarId = await uploadAndOpen(accountant, 'CL-7902-wrong-total.pdf');
    await waitForReview(accountant);
    await accountant.getByRole('tab', { name: /validation/i }).click();
    const summary = accountant.getByRole('status', { name: 'Extraction summary' });
    await expect(summary).toContainText('Validation: Invalid');
    await expect(accountant.getByRole('tabpanel', { name: 'Validation' }).getByText('Error').first()).toBeVisible();
    await accountant.getByRole('tab', { name: /extracted fields/i }).click();
    await accountant.getByRole('button', { name: 'Edit Total', exact: true }).click();
    const form = accountant.getByRole('form', { name: 'Correct Total' });
    await form.getByRole('textbox', { name: 'Total', exact: true }).fill('541.25');
    await form.getByLabel(/^Reason/).fill('Printed total does not match the lines plus tax');
    await form.getByRole('button', { name: 'Save' }).click();
    await expect(summary).toContainText('Validation: Valid');
    await accountant.getByRole('button', { name: 'Submit for approval' }).click();
    await expect(accountant.getByRole('list', { name: 'Invoice status' })).toContainText('ReviewReviewed');
  });

  test('15-16 the Approver approves it; payment stays Unpaid', async () => {
    await approver.goto('/reviews');
    await approver.getByRole('link', { name: /CL-7902/ }).first().click();
    await expect(approver).toHaveURL(new RegExp(cedarId));
    await approver.getByRole('button', { name: 'Approve', exact: true }).click();
    await approver.getByRole('dialog').getByRole('button', { name: 'Approve', exact: true }).click();
    // "Approved" is also a lifecycle step label, so wait for the decision itself (toast, dialog gone).
    await expect(approver.getByText('Invoice approved')).toBeVisible();
    await expect(approver.getByRole('dialog')).toHaveCount(0);
    await expect(approver.getByText('Unpaid').first()).toBeVisible();
  });

  test('17 record a partial payment against the approved invoice', async () => {
    await accountant.goto(`/payments/new?invoiceId=${cedarId}`);
    await accountant.getByLabel('Amount', { exact: true }).fill('200.00');
    await accountant.getByLabel(/^Amount for /).fill('200.00');
    await accountant.getByRole('button', { name: 'Record payment' }).click();
    await expect(accountant).toHaveURL(/\/payments\/[0-9a-f-]{36}$/);
    // Arrange: the bank rows of the demo CSV need payments to match (docs/27 note).
    const token = await tokenOf(accountant);
    const headers = { Authorization: `Bearer ${token}` };
    const vendors = (await (await accountant.request.get(`${API}/vendors?pageSize=100`, { headers })).json()).data;
    const idOf = (needle: string) => vendors.find((v: { name: string }) => v.name.toLowerCase().includes(needle)).id;
    for (const payment of PAYMENTS.slice(4, 8)) {
      const usd = ['northwind', 'harbor'].includes(payment.vendor);
      const res = await accountant.request.post(`${API}/payments`, {
        headers,
        data: {
          vendorId: idOf(payment.vendor),
          paymentDate: payment.date,
          amount: payment.amount,
          currency: usd ? 'USD' : 'INR',
          reference: payment.reference,
        },
      });
      expect(res.status()).toBe(201);
    }
  });

  test('18-19 upload the bank CSV with its mapping and run matching', async () => {
    await accountant.goto('/reconciliation/import');
    await accountant.getByLabel('CSV file (up to 5 MB)').setInputFiles(join(DEMO, 'bank', 'demo-bank-statement.csv'));
    await expect(accountant.getByText('6 rows can be imported, 0 cannot.')).toBeVisible();
    await accountant.getByRole('button', { name: 'Import', exact: true }).click();
    await accountant.getByRole('link', { name: 'View transactions' }).click();
    await expect(accountant).toHaveURL(/\/reconciliation\/[0-9a-f-]{36}$/);
    await accountant.getByRole('button', { name: 'Find matches' }).click();
    await expect(accountant.getByText('Exact match').first()).toBeVisible({ timeout: 60_000 });
  });

  test('20-22 exact, partial, unmatched and mismatch rows; confirm one by hand', async () => {
    const table = accountant.getByRole('table', { name: 'Bank transactions' });
    await expect(table.getByText('Exact match').first()).toBeVisible();
    await expect(table.getByText(/Partial payment|Partially matched/).first()).toBeVisible();
    await expect(table.getByText(/Amount mismatch/).first()).toBeVisible();
    await expect(table.getByText('Money in', { exact: true }).first()).toBeVisible();
    await table.getByRole('row', { name: /INDIGO/ }).getByRole('button', { name: /Review/ }).click();
    await expect(accountant.getByText(/Exact match/).first()).toBeVisible();
    await accountant.getByRole('region', { name: 'Selected transaction' }).getByRole('button', { name: 'Confirm', exact: true }).first().click();
    await expect(table.getByRole('row', { name: /INDIGO/ })).toContainText('Matched');
  });

  test('23 the invoice shows its allocation and outstanding amount', async () => {
    await accountant.goto(`/invoices/${cedarId}`);
    await expect(accountant.getByText('Partially paid').first()).toBeVisible();
    await accountant.getByRole('tab', { name: /payments/i }).click();
    await expect(accountant.getByText('200.00').first()).toBeVisible();
  });

  test('24-25 open Reports and export a report as CSV', async () => {
    // /reports lists the reports as cards (R9); the invoice report holds the download buttons.
    await accountant.goto('/reports');
    await expect(accountant.getByRole('heading', { name: 'Reports' })).toBeVisible();
    await accountant.goto('/reports?report=invoices');
    const download = accountant.waitForEvent('download');
    await accountant.getByRole('button', { name: 'Download CSV' }).click();
    const file = await download;
    expect(file.suggestedFilename()).toMatch(/\.csv$/);
  });
});
