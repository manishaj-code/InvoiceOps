// Email intake in a real browser, with the server switch on and off (ALLOW_EMAIL_INTAKE).
// No mail server is contacted: the saved host is `localhost`, which the server refuses to
// connect to, and the imported and held emails are rows written straight to the test schema.
// Run with `npm run test:e2e -- email-intake`; the switch comes from the environment or .env.
import { PrismaClient } from '@prisma/client';
import { expect, test, type Page } from '@playwright/test';
import { assertTestDatabaseUrl } from '../scripts/test-db-url.cjs';

const PASSWORD = process.env.SEED_DEMO_PASSWORD || 'Demo#12345';
const API = process.env.E2E_API ?? 'http://localhost:3000/api';
const SHOTS = process.env.E2E_SHOTS;
const SUBJECT = 'Browser check invoice';

async function signIn(page: Page, role: 'admin' | 'accountant') {
  await page.goto('/login');
  await page.getByLabel('Email').fill(`${role}@demo.invoiceops.test`);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).not.toHaveURL(/\/login/);
}

/** The switch as the running server reports it, so the spec cannot disagree with it. */
async function intakeAllowed(page: Page): Promise<boolean> {
  const login = await page.request.post(`${API}/auth/login`, {
    data: { email: 'admin@demo.invoiceops.test', password: PASSWORD },
  });
  const { data } = await login.json();
  const me = await page.request.get(`${API}/auth/me`, {
    headers: { Authorization: `Bearer ${data.accessToken}` },
  });
  return (await me.json()).data.features.emailIntake;
}

const fitsWidth = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

const shot = async (page: Page, name: string) => {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
};

/** One imported email (linked to a seeded invoice) and one held email. */
async function addEmails(): Promise<string> {
  const url = assertTestDatabaseUrl(process.env.DATABASE_URL);
  const prisma = new PrismaClient({ datasources: { db: { url } } });
  try {
    const invoice = await prisma.invoice.findFirstOrThrow({
      where: { organization: { isDemo: true }, deletedAt: null },
      orderBy: { createdAt: 'desc' },
    });
    const { organizationId } = invoice;
    const base = {
      organizationId,
      uidValidity: 1n,
      sender: 'billing@vendor.invalid',
      receivedAt: new Date(),
    };
    await prisma.invoice.update({ where: { id: invoice.id }, data: { source: 'EMAIL' } });
    await prisma.emailMessage.create({
      data: {
        ...base,
        messageKey: 'e2e-imported',
        uid: 1n,
        subject: SUBJECT,
        status: 'IMPORTED',
        attachments: {
          create: {
            organizationId,
            partId: '2',
            fileName: 'invoice.pdf',
            mimeType: 'application/pdf',
            sizeBytes: 2048,
            status: 'IMPORTED',
            invoiceId: invoice.id,
          },
        },
      },
    });
    await prisma.emailMessage.create({
      data: {
        ...base,
        messageKey: 'e2e-held',
        uid: 2n,
        subject: `${SUBJECT} (held)`,
        status: 'HELD',
        reason: 'The sender is not in the allowed list',
      },
    });
    return invoice.id;
  } finally {
    await prisma.$disconnect();
  }
}

test('switch off: no email screens, links or routes', async ({ page }) => {
  test.skip(await intakeAllowed(page), 'the server has email intake on');
  await signIn(page, 'admin');

  await page.goto('/invoices');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Email imports' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Email intake' })).toHaveCount(0);
  await shot(page, 'intake-off-invoices');

  for (const path of ['/settings/email-intake', '/invoices/email']) {
    await page.goto(path);
    await expect(page.getByRole('heading', { name: 'Email intake' })).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Email imports' })).toHaveCount(0);
  }
});

test('switch on: settings, a refused test, imported and held emails', async ({ page }) => {
  test.skip(!(await intakeAllowed(page)), 'the server has email intake off');
  const invoiceId = await addEmails();
  await signIn(page, 'admin');

  await page.goto('/settings/email-intake');
  await expect(page.getByRole('heading', { level: 1, name: 'Email intake' })).toBeVisible();
  // A mailbox left by an earlier run is removed, so the steps below start from nothing.
  const disconnect = page.getByRole('button', { name: 'Disconnect' });
  await expect(page.getByLabel('IMAP server')).toBeVisible();
  if (await disconnect.isVisible()) {
    await disconnect.click();
    await page.getByRole('dialog').getByRole('button', { name: 'Disconnect' }).click();
  }
  await expect(page.getByText('Not set up')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Turn intake on' })).toBeDisabled();

  await page.getByLabel('IMAP server').fill('localhost');
  await page.getByLabel('Email address').fill('invoices@example.com');
  await page.getByLabel('Password', { exact: true }).fill('not-a-real-password');
  await page.getByRole('button', { name: 'Save settings' }).click();
  await expect(page.getByRole('button', { name: 'Test connection' })).toBeEnabled();
  await expect(page.getByLabel('Password', { exact: true })).toHaveValue('');

  await page.getByRole('button', { name: 'Test connection' }).click();
  await expect(page.getByText('Error', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Turn intake on' })).toBeDisabled();
  await shot(page, 'intake-settings');

  await page.setViewportSize({ width: 390, height: 800 });
  expect(await fitsWidth(page)).toBe(true);
  await shot(page, 'intake-settings-390');
  await page.setViewportSize({ width: 1366, height: 800 });

  await page.getByRole('link', { name: 'Imported emails' }).click();
  await expect(page.getByRole('heading', { level: 2, name: SUBJECT, exact: true })).toBeVisible();
  await shot(page, 'intake-imported');
  await page.getByRole('link', { name: 'Open invoice for invoice.pdf' }).click();
  await expect(page).toHaveURL(new RegExp(invoiceId));
  await expect(page.getByText('billing@vendor.invalid').first()).toBeVisible();
  await shot(page, 'intake-invoice-detail');

  await page.goto('/invoices/email?status=HELD');
  await page.getByRole('button', { name: `Reject: ${SUBJECT} (held)` }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Reject email' }).click();
  await expect(page.getByText('No emails are waiting for a decision')).toBeVisible();

  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto('/invoices/email?status=REJECTED');
  await expect(page.getByRole('heading', { level: 2, name: `${SUBJECT} (held)` })).toBeVisible();
  expect(await fitsWidth(page)).toBe(true);
  await shot(page, 'intake-rejected-390');
});

test('switch on: an accountant gets the email list but not the mailbox settings', async ({
  page,
}) => {
  test.skip(!(await intakeAllowed(page)), 'the server has email intake off');
  await signIn(page, 'accountant');
  await page.goto('/invoices');
  await page.getByRole('link', { name: 'Email imports' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Email imports' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Mailbox settings' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Email intake' })).toHaveCount(0);
});
