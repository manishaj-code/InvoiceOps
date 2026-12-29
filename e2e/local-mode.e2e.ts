// The local pipeline (AWS_LIVE=no) in a real browser, from upload to payment: documents are
// read on the server without AWS, every screen says so, failures are clear, and the originals
// stay available for a retry. Run it with
//   E2E_PIPELINE=local npm run test:e2e -- e2e/local-mode.e2e.ts
// (the 25-step demo expects the demo adapter and does not apply in this mode).
import { expect, test, type Browser, type Page } from '@playwright/test';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';

test.skip(process.env.E2E_PIPELINE !== 'local', 'needs the stack started with E2E_PIPELINE=local');

const PASSWORD = process.env.SEED_DEMO_PASSWORD || 'Demo#12345';
const API = process.env.E2E_API ?? 'http://localhost:3000/api';
const TOKEN_KEY = 'invoiceops.accessToken';
const INVOICES = join(__dirname, '..', 'demo', 'invoices');
const FIXTURES = join(__dirname, 'fixtures');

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

type Upload = string | { name: string; mimeType: string; buffer: Buffer };

/** Uploads one file on the upload screen and opens the invoice it created. */
async function uploadAndOpen(page: Page, file: Upload): Promise<string> {
  await page.goto('/invoices/upload');
  await page.locator('input[type=file]').setInputFiles(file);
  await page.getByRole('link', { name: 'View invoice' }).first().click();
  await expect(page).toHaveURL(/\/invoices\/[0-9a-f-]{36}$/);
  return page.url().split('/').pop() as string;
}

/** The first element showing this text (a name can also sit in a collapsed note, hidden). */
const shown = (page: Page, text: string | RegExp) =>
  page.getByText(text).locator('visible=true').first();

/**
 * Decides "Not a duplicate" for every pair listed on the open invoice's Duplicates tab. The tab
 * lists only pairs that involve this invoice, so earlier invoices keep their own decisions. It
 * waits for the list to load first (counting the buttons earlier would see none).
 */
async function dismissListedDuplicates(page: Page): Promise<void> {
  await page.getByRole('tab', { name: /duplicates/i }).click();
  const loaded = page
    .getByRole('list', { name: 'Reasons' })
    .first()
    .or(page.getByText('No possible duplicates were found.'));
  await expect(loaded).toBeVisible();
  const undecided = page.locator('button:not([disabled])', { hasText: 'Not a duplicate' });
  for (let left = await undecided.count(); left > 0; left -= 1) {
    await undecided.first().click();
    await expect(undecided).toHaveCount(left - 1);
  }
}

async function waitForReview(page: Page): Promise<void> {
  await expect(page.getByText('Needs review').first()).toBeVisible({ timeout: 180_000 });
}

/** A valid, completely white PNG: nothing on it can be read. Built here, no file needed. */
function blankPng(size = 160): Buffer {
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (bytes: Buffer) => {
    let c = 0xffffffff;
    for (const byte of bytes) c = crcTable[(c ^ byte) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const check = Buffer.alloc(4);
    check.writeUInt32BE(crc(body));
    return Buffer.concat([length, body, check]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header.set([8, 0, 0, 0, 0], 8); // 8-bit grey, no interlace
  const rows = Buffer.alloc((size + 1) * size, 255);
  for (let y = 0; y < size; y += 1) rows[y * (size + 1)] = 0; // filter byte of each row
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(rows)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

test.describe.serial('local pipeline (AWS_LIVE=no)', () => {
  let accountant: Page;
  let approver: Page;
  let sumId = '';
  let cedarId = '';

  // On a database that already holds the same invoices, the duplicates must be decided by a person
  // before approval, so the approval workflow is skipped there (E2E_SKIP_WORKFLOW=1).
  const skipWorkflow = () => test.skip(process.env.E2E_SKIP_WORKFLOW === '1', 'needs a database without earlier copies of these invoices');

  test.beforeAll(async ({ browser }) => {
    accountant = await signIn(browser, 'accountant');
    approver = await signIn(browser, 'approver');
  });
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

  test('1 the server reports the local pipeline and the app shows no demo banner', async () => {
    await accountant.goto('/');
    await expect(accountant.getByRole('heading', { name: 'Dashboard' })).toBeVisible();
    await expect(accountant.getByText(/Demo AI adapter/)).toHaveCount(0);
    const token = await tokenOf(accountant);
    const response = await accountant.request.get(`${API}/extraction/provider`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(response.status()).toBe(200);
    expect((await response.json()).data.mode).toBe('LOCAL');
  });

  test('2 a digital PDF: processed without AWS, values, source badge, line items, validation', async ({
    browser,
  }) => {
    sumId = await uploadAndOpen(accountant, join(INVOICES, 'SUM-2026-00432.pdf'));
    // The original is served only through the authorised endpoint.
    const anonymous = await browser.newContext();
    expect((await anonymous.request.get(`${API}/invoices/${sumId}/document`)).status()).toBe(401);
    await anonymous.close();
    const token = await tokenOf(accountant);
    const stored = await accountant.request.get(`${API}/invoices/${sumId}/document`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(stored.status()).toBe(200);
    expect(stored.headers()['content-type']).toContain('pdf');

    await expect(accountant.getByRole('heading', { name: 'Processing status' })).toBeVisible();
    await expect(accountant.getByText('Local processing (no AWS)').first()).toBeVisible();
    await waitForReview(accountant);

    // What the document prints, extracted without AWS.
    await expect(shown(accountant, 'SUM-2026-00432')).toBeVisible();
    await expect(shown(accountant, 'Summit Office Supplies LLC')).toBeVisible();
    await expect(accountant.getByText('PDF text (local)').first()).toBeVisible();
    const page = await accountant.locator('body').innerText();
    expect(page).not.toMatch(/textract|bedrock|live ai|demo ai adapter/i);

    // The extraction panel says what was used.
    await accountant.locator('summary', { hasText: 'No model is used' }).click();
    await expect(accountant.getByText(/Read on this server without AWS/)).toBeVisible();

    await accountant.getByRole('tab', { name: /line items/i }).click();
    await expect(accountant.getByText('Laptop docking stations')).toBeVisible();
    await expect(accountant.getByText('Wireless keyboards')).toBeVisible();

    await accountant.getByRole('tab', { name: /extracted fields/i }).click();
    await accountant.getByRole('button', { name: 'Show source of Invoice number' }).click();
    await expect(
      accountant.getByRole('button', { name: 'Source of Invoice number', exact: true }),
    ).toHaveAttribute('data-active', 'true');

    await accountant.getByRole('tab', { name: /validation/i }).click();
    await expect(accountant.getByText(/tax|total|sum/i).first()).toBeVisible();
  });

  test('3 a re-scan of the same invoice is flagged as a duplicate with reasons', async () => {
    await uploadAndOpen(accountant, join(INVOICES, 'SUM-2026-00432-rescan.pdf'));
    await waitForReview(accountant);
    await accountant.getByRole('tab', { name: /duplicates/i }).click();
    await expect(accountant.getByRole('list', { name: 'Reasons' }).first()).toBeVisible();
    // A person decides it: the pair is then marked as not a duplicate.
    await dismissListedDuplicates(accountant);
    await expect(accountant.getByText('Dismissed: not a duplicate').first()).toBeVisible();
  });

  test('4 the wrong total is caught, corrected by a person, and submitted for approval', async () => {
    skipWorkflow();
    cedarId = await uploadAndOpen(accountant, join(INVOICES, 'CL-7902-wrong-total.pdf'));
    await waitForReview(accountant);
    await accountant.getByRole('tab', { name: /validation/i }).click();
    const summary = accountant.getByRole('status', { name: 'Extraction summary' });
    await expect(summary).toContainText('Validation: Invalid');
    await accountant.getByRole('tab', { name: /extracted fields/i }).click();
    await accountant.getByRole('button', { name: 'Edit Total', exact: true }).click();
    const form = accountant.getByRole('form', { name: 'Correct Total' });
    await form.getByRole('textbox', { name: 'Total', exact: true }).fill('541.25');
    await form.getByLabel(/^Reason/).fill('Printed total does not match the lines plus tax');
    await form.getByRole('button', { name: 'Save' }).click();
    await expect(summary).toContainText('Validation: Valid');

    // On a database that already holds earlier copies of this invoice, each pair involving THIS
    // invoice is a possible duplicate that a person must decide before approval. On an empty one
    // there are none.
    await dismissListedDuplicates(accountant);
    await accountant.getByRole('tab', { name: /extracted fields/i }).click();
    await accountant.getByRole('button', { name: 'Submit for approval' }).click();
    await expect(accountant.getByRole('list', { name: 'Invoice status' })).toContainText(
      'ReviewReviewed',
    );
  });

  test('5 the Approver approves it; payment stays Unpaid', async () => {
    skipWorkflow();
    // By id, never "the first CL-7902 in the queue": on a database that already holds other
    // invoices with this number that could approve someone else's invoice.
    await approver.goto(`/invoices/${cedarId}`);
    await expect(approver).toHaveURL(new RegExp(cedarId));
    await approver.getByRole('button', { name: 'Approve', exact: true }).click();
    await approver.getByRole('dialog').getByRole('button', { name: 'Approve', exact: true }).click();
    await expect(approver.getByText('Invoice approved')).toBeVisible();
    await expect(approver.getByRole('dialog')).toHaveCount(0);
    await expect(approver.getByText('Unpaid').first()).toBeVisible();
  });

  test('6 a partial payment is recorded and the invoice shows what is outstanding', async () => {
    skipWorkflow();
    await accountant.goto(`/payments/new?invoiceId=${cedarId}`);
    await accountant.getByLabel('Amount', { exact: true }).fill('200.00');
    await accountant.getByLabel(/^Amount for /).fill('200.00');
    await accountant.getByRole('button', { name: 'Record payment' }).click();
    await expect(accountant).toHaveURL(/\/payments\/[0-9a-f-]{36}$/);
    const paymentUrl = accountant.url();
    await accountant.goto(`/invoices/${cedarId}`);
    await expect(accountant.getByText('Partially paid').first()).toBeVisible();
    await accountant.getByRole('tab', { name: /payments/i }).click();
    await expect(accountant.getByText('200.00').first()).toBeVisible();

    // E2E_VOID_TEST_PAYMENT=1 takes the test payment back out of the books (a database that is
    // not a throw-away one): reverse its allocation, then void it. Both keep their history.
    if (process.env.E2E_VOID_TEST_PAYMENT === '1') {
      await accountant.goto(paymentUrl);
      await accountant.getByRole('button', { name: /^Reverse/ }).first().click();
      const reverse = accountant.getByRole('dialog');
      await reverse.getByLabel(/reason/i).fill('Automated test payment: taking it back out');
      await reverse.getByRole('button', { name: 'Reverse allocation' }).click();
      await expect(accountant.getByText('Allocation reversed', { exact: true }).first()).toBeVisible();
      await accountant.getByRole('button', { name: 'Void payment' }).click();
      const voiding = accountant.getByRole('dialog');
      await voiding.getByLabel(/reason/i).fill('Automated test payment: taking it back out');
      await voiding.getByRole('button', { name: 'Void this payment' }).click();
      await expect(accountant.getByText('Payment voided', { exact: true }).first()).toBeVisible();
    }
  });

  test('7 a scanned PDF (no text layer) is read by OCR and marked for review', async () => {
    await uploadAndOpen(accountant, join(FIXTURES, 'STS-26-27-152-gst-scan.pdf'));
    await waitForReview(accountant);

    await expect(shown(accountant, 'STS/26-27/152')).toBeVisible();
    await expect(shown(accountant, 'Saffron Tech Solutions Pvt Ltd')).toBeVisible();
    await expect(shown(accountant, 'Local OCR')).toBeVisible();
    // Recognised amounts, dates and identifiers are always checked by a person.
    const summary = accountant.getByRole('status', { name: 'Extraction summary' });
    await expect(summary).toContainText(/[1-9]\d* fields? need/);
    await expect(accountant.getByRole('list', { name: 'Extraction warnings' })).toContainText(
      'read by OCR',
    );
    await accountant.getByRole('tab', { name: /line items/i }).click();
    await expect(accountant.getByText(/Data\s?migration\s?services/).first()).toBeVisible();
  });

  test('8 an image upload (PNG) is read by OCR', async () => {
    await uploadAndOpen(accountant, join(FIXTURES, 'SUM-2026-00432-page.png'));
    await waitForReview(accountant);

    await expect(shown(accountant, 'SUM-2026-00432')).toBeVisible();
    await expect(shown(accountant, 'Local OCR')).toBeVisible();
    expect(await accountant.locator('body').innerText()).not.toMatch(/textract|bedrock|live ai/i);
  });

  test('9 a blank image fails with a clear message, keeps the original, and can be retried', async () => {
    const id = await uploadAndOpen(accountant, {
      name: 'blank.png',
      mimeType: 'image/png',
      buffer: blankPng(),
    });
    await expect(accountant.getByText(/clearer copy/).first()).toBeVisible({ timeout: 180_000 });
    await expect(accountant.getByText('Failed').first()).toBeVisible();

    // The original stays in storage, ready for a retry without uploading again.
    const token = await tokenOf(accountant);
    const headers = { Authorization: `Bearer ${token}` };
    expect((await accountant.request.get(`${API}/invoices/${id}/document`, { headers })).status()).toBe(200);

    await accountant.getByRole('button', { name: /retry/i }).first().click();
    await expect
      .poll(
        async () => {
          const job = (await (await accountant.request.get(`${API}/invoices/${id}/job`, { headers })).json()).data;
          return `${job.latest?.attempt}:${job.processingStatus}`;
        },
        { timeout: 180_000 },
      )
      .toBe('2:FAILED');
  });

  test('10 a 12-page document is refused with the page limit, never half processed', async () => {
    const id = await uploadAndOpen(accountant, join(FIXTURES, 'twelve-pages.pdf'));
    await expect(accountant.getByText(/12 pages/).first()).toBeVisible({ timeout: 180_000 });
    await expect(accountant.getByText(/at most 10/).first()).toBeVisible();
    await expect(accountant.getByText('Failed').first()).toBeVisible();

    const token = await tokenOf(accountant);
    const extraction = await accountant.request.get(`${API}/invoices/${id}/extraction`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    // No partial result was saved: there is no extraction to show.
    const body = (await extraction.json()).data;
    expect(body?.providerMode ?? null).toBeNull();
  });
});
