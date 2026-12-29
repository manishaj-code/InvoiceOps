// The assistant's money actions in a real browser: find matches, confirm all exact matches,
// reject a suggestion, record a payment and allocate. It sets its records up through the API
// on approved, unpaid invoices of the seed, and runs after the other specs so they keep theirs.
// Run with `npm run test:e2e -- e2e/money-actions.e2e.ts`.
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { join } from 'node:path';

const PASSWORD = process.env.SEED_DEMO_PASSWORD || 'Demo#12345';
const API = process.env.E2E_API ?? 'http://localhost:3000/api';
const BANK_DATE = new Date().toISOString().slice(0, 10);

interface Invoice {
  id: string;
  invoiceNumber: string;
  vendor: { id: string; name: string } | null;
  currency: string;
  totalAmount: string;
  paymentStatus: string;
}

async function signIn(page: Page) {
  await page.goto('/login');
  await page.getByLabel('Email').fill('accountant@demo.invoiceops.test');
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).not.toHaveURL(/\/login/);
}

async function api<T>(page: Page, path: string, data?: object): Promise<T> {
  const token = await page.evaluate(() => sessionStorage.getItem('invoiceops.accessToken'));
  const options = { headers: { Authorization: `Bearer ${token}` } };
  const response = data
    ? await page.request.post(`${API}${path}`, { ...options, data })
    : await page.request.get(`${API}${path}`, options);
  expect(response.ok(), `${path}: ${await response.text()}`).toBe(true);
  return ((await response.json()) as { data: T }).data;
}

const answers = (page: Page) => page.getByRole('log', { name: 'Questions and answers' });

/** Asks for the statement again and waits for the new card: earlier ones are out of date. */
async function showStatement(page: Page) {
  const cards = answers(page).getByRole('region', { name: /^Bank statement:/ });
  const before = await cards.count();
  await page.getByLabel('Ask the assistant').fill('Show my bank statement');
  await page.getByRole('button', { name: 'Send' }).click();
  await expect(cards).toHaveCount(before + 1);
  return cards.last();
}

/** The confirmation card that just appeared; confirms it and waits for the outcome. */
async function confirmCard(page: Page, title: string | RegExp, outcome: string, reason?: string) {
  const card = answers(page).getByRole('region', { name: title }).last();
  await expect(card).toBeVisible();
  if (reason) await card.getByLabel('Why is this suggestion wrong?').fill(reason);
  await card.getByRole('button', { name: 'Confirm', exact: true }).click();
  await expect(card.getByRole('status')).toContainText(outcome);
}

test('money actions happen only after a confirmation, and each one once', async ({ page }) => {
  await signIn(page);
  const unpaid = (
    await api<Invoice[]>(page, '/invoices?approvalStatus=APPROVED&paymentStatus=UNPAID&pageSize=50')
  ).filter((invoice) => invoice.vendor && invoice.invoiceNumber);
  expect(unpaid.length, 'approved, unpaid invoices in the seed').toBeGreaterThanOrEqual(2);
  const [toRecord, toAllocate] = unpaid;
  const { currency } = toAllocate;
  const vendorId = toAllocate.vendor!.id;

  const payment = (amount: string, reference: string) =>
    api<{ paymentNumber: string }>(page, '/payments', {
      vendorId,
      paymentDate: BANK_DATE,
      amount,
      currency,
      reference,
    });
  const bankRow = (amount: string, reference: string, description: string, inCurrency = currency) =>
    api(page, '/reconciliation/transactions', {
      accountLabel: 'E2E money actions',
      txnDate: BANK_DATE,
      direction: 'DEBIT',
      amount,
      currency: inCurrency,
      reference,
      description,
    });

  await payment('4321.11', 'E2E-EXACT-1');
  await payment('4321.12', 'E2E-EXACT-2');
  const spare = await payment('1.11', 'E2E-EXACT-3');
  const doubtful = await payment('2222.22', 'E2E-DOUBT');
  await bankRow('4321.11', 'E2E-EXACT-1', 'Transfer one');
  await bankRow('4321.12', 'E2E-EXACT-2', 'Transfer two');
  await bankRow('1.11', 'E2E-EXACT-3', 'Transfer three');
  await bankRow('2222.22', '', 'Unlabelled transfer');
  await bankRow(
    toRecord.totalAmount,
    'E2E-RECORD',
    `Payment ${toRecord.invoiceNumber} ${toRecord.vendor!.name}`,
    toRecord.currency,
  );

  await page.goto('/assistant');
  let statement = await showStatement(page);
  await answers(page).getByRole('button', { name: 'Find matches' }).click();
  await confirmCard(page, 'Find matches', 'Matches searched.');

  // All exact matches at once.
  statement = await showStatement(page);
  await statement.getByRole('button', { name: 'Confirm all exact matches (3)' }).click();
  const all = answers(page).getByRole('region', { name: 'Confirm all exact matches (3)' }).last();
  await expect(all).toContainText('No new payment is created.');
  await page.screenshot({ path: join(__dirname, 'test-results', 'money-confirm-all.png') });
  await confirmCard(page, 'Confirm all exact matches (3)', 'Confirmed 3 exact matches.');

  // Reject needs a reason.
  await showStatement(page);
  await answers(page)
    .getByRole('button', { name: `Reject ${doubtful.paymentNumber}` })
    .last()
    .click();
  await confirmCard(page, 'Reject suggestion', 'Suggestion rejected.', 'Another payee');

  // Record a payment for the approved invoice the bank row names.
  await showStatement(page);
  await answers(page)
    .getByRole('button', { name: `Record payment for ${toRecord.invoiceNumber}` })
    .last()
    .click();
  await confirmCard(page, 'Record payment', 'Payment recorded and matched. No money was moved.');
  expect((await api<Invoice>(page, `/invoices/${toRecord.id}`)).paymentStatus).toBe('PAID');

  // Allocate the unallocated money of a matched payment.
  await showStatement(page);
  await answers(page)
    .getByRole('button', {
      name: `Allocate 1.11 ${currency} of ${spare.paymentNumber} to ${toAllocate.invoiceNumber}`,
    })
    .last()
    .click();
  await confirmCard(page, 'Allocate payment', 'Payment allocated to the invoice.');
  expect((await api<Invoice>(page, `/invoices/${toAllocate.id}`)).paymentStatus).toBe(
    'PARTIALLY_PAID',
  );

  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(
    violations
      .filter((v) => v.impact === 'serious' || v.impact === 'critical')
      .map((v) => `${v.id}: ${v.nodes.length} element(s)`),
  ).toEqual([]);
  for (const [width, height] of [
    [390, 844],
    [768, 1024],
  ]) {
    await page.setViewportSize({ width, height });
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow, `page scrolls sideways at ${width}px`).toBeLessThanOrEqual(0);
    await page.screenshot({ path: join(__dirname, 'test-results', `money-${width}.png`) });
  }
});
