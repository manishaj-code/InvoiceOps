// The Daily Operations screen in a real browser: each role's list, its links and a phone width.
// Read-only: it signs in, opens screens and follows links, and saves nothing.
// Run with `npm run test:e2e -- e2e/worklist.e2e.ts` on a seeded database.
import { expect, test, type Page } from '@playwright/test';

const PASSWORD = process.env.SEED_DEMO_PASSWORD || 'Demo#12345';
const SHOTS = process.env.E2E_SHOTS;

async function openToday(page: Page, role: 'accountant' | 'approver') {
  await page.goto('/login');
  await page.getByLabel('Email').fill(`${role}@demo.invoiceops.test`);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).not.toHaveURL(/\/login/);
  await page.getByRole('link', { name: 'Daily Operations', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Daily Operations' })).toBeVisible();
}

const steps = (page: Page) => page.getByRole('main').getByRole('listitem').getByRole('link');

const fitsWidth = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

async function hrefs(page: Page) {
  return steps(page).evaluateAll((links) => links.map((link) => link.getAttribute('href') ?? ''));
}

test('the accountant gets an ordered list whose steps open real screens', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  await openToday(page, 'accountant');
  await expect(steps(page).first()).toBeVisible();
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/today-accountant.png`, fullPage: true });

  // One link of each kind of destination.
  const byKind = new Map((await hrefs(page)).map((h) => [h.split(/[/?]/)[1], h]));
  for (const href of byKind.values()) {
    await page.goto(href);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.getByRole('heading', { name: /not found|not allowed/i })).toHaveCount(0);
  }

  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto('/today');
  await expect(steps(page).first()).toBeVisible();
  expect(await fitsWidth(page)).toBe(true);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/today-390.png` });
  expect(errors).toEqual([]);
});

test('the approver sees no payment or bank work', async ({ page }) => {
  await openToday(page, 'approver');
  await expect(
    steps(page).first().or(page.getByText('Nothing needs you today')),
  ).toBeVisible();
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/today-approver.png`, fullPage: true });
  for (const href of await hrefs(page)) expect(href).toMatch(/^\/invoices\//);
});
