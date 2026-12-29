// R10: accessibility (axe) on every route, the viewport matrix, keyboard shortcuts and reduced motion.
// Run with `npm run test:e2e` (the runner seeds the test schema and starts its own services).
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const PASSWORD = process.env.SEED_DEMO_PASSWORD || 'Demo#12345';
const API = process.env.E2E_API ?? 'http://localhost:3000/api';
const TOKEN_KEY = 'invoiceops.accessToken';

const VIEWPORTS = [
  { name: '390x844', width: 390, height: 844 },
  { name: '768x1024', width: 768, height: 1024 },
  { name: '1024x768', width: 1024, height: 768 },
  { name: '1366x768', width: 1366, height: 768 },
  { name: '1920x1080', width: 1920, height: 1080 },
] as const;

async function signInAsAdmin(page: Page): Promise<string> {
  await page.goto('/login');
  await page.getByLabel('Email').fill('admin@demo.invoiceops.test');
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).not.toHaveURL(/\/login/);
  const token = await page.evaluate((key) => sessionStorage.getItem(key), TOKEN_KEY);
  expect(token).toBeTruthy();
  return token as string;
}

async function firstId(page: Page, token: string, path: string): Promise<string> {
  const response = await page.request.get(`${API}${path}`, { headers: { Authorization: `Bearer ${token}` } });
  expect(response.ok(), `${path} answered ${response.status()}`).toBe(true);
  const body = (await response.json()) as { data: { id: string }[] };
  expect(body.data.length, `${path} returned no rows to open`).toBeGreaterThan(0);
  return body.data[0].id;
}

/** Waits until the page has finished its first load (no skeleton or loading status left). */
async function settled(page: Page): Promise<void> {
  await page.waitForLoadState('networkidle');
  await expect(page.getByText('Loading page')).toHaveCount(0);
}

const horizontalOverflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test.describe.serial('accessibility and responsive checks', () => {
  let page: Page;
  let routes: string[] = [];
  let pages: Record<string, string> = {};

  test.beforeAll(async ({ browser }) => {
    page = await (await browser.newContext()).newPage();
    const token = await signInAsAdmin(page);
    const [invoice, vendor, payment, statement] = await Promise.all([
      firstId(page, token, '/invoices?pageSize=1'),
      firstId(page, token, '/vendors?pageSize=1'),
      firstId(page, token, '/payments?pageSize=1'),
      firstId(page, token, '/reconciliation?pageSize=1'),
    ]);
    pages = {
      shell: '/',
      dashboard: '/',
      list: '/invoices',
      detail: `/invoices/${invoice}`,
      queue: '/reviews',
      statement: `/reconciliation/${statement}`,
    };
    routes = [
      '/', '/invoices', '/invoices/upload', '/assistant', `/invoices/${invoice}`, '/reviews', '/vendors', `/vendors/${vendor}`,
      '/payments', '/payments/new', `/payments/${payment}`, '/reconciliation', '/reconciliation/import',
      `/reconciliation/${statement}`, '/reports', '/reports?report=invoices', '/settings/users',
      '/settings/organization', '/settings/profile',
    ];
  });
  test.afterAll(async () => {
    await page?.context().close();
  });

  test('axe finds no serious or critical violation on any signed-in route', async () => {
    const failures: string[] = [];
    for (const route of routes) {
      await page.goto(route);
      await settled(page);
      // Source outlines on the PDF follow the printed boxes, so they can be small. WCAG 2.5.8 allows
      // that when an equivalent control of adequate size exists: each field row has "Show source".
      const { violations } = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
        .exclude('[data-source-outline]')
        .analyze();
      for (const v of violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) {
        const nodes = v.nodes.map((n) => `${n.target.join(' ')} <${n.html.slice(0, 120)}>`).join(' | ');
        failures.push(`${route}: ${v.id} (${v.impact}) on ${v.nodes.length} node(s): ${nodes}`);
      }
    }
    expect(failures, failures.join('\n')).toEqual([]);
  });

  test('axe finds no serious or critical violation on sign-in and sign-up', async ({ browser }) => {
    const anonymous = await (await browser.newContext()).newPage();
    const failures: string[] = [];
    for (const route of ['/login', '/signup']) {
      await anonymous.goto(route);
      await anonymous.waitForLoadState('networkidle');
      const { violations } = await new AxeBuilder({ page: anonymous })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
        .analyze();
      for (const v of violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) {
        failures.push(`${route}: ${v.id} (${v.impact}) e.g. ${v.nodes[0]?.target.join(' ')}`);
      }
    }
    await anonymous.context().close();
    expect(failures, failures.join('\n')).toEqual([]);
  });

  for (const viewport of VIEWPORTS) {
    test(`no horizontal page scroll at ${viewport.name}`, async () => {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      const wide: string[] = [];
      for (const [name, route] of Object.entries(pages)) {
        await page.goto(route);
        await settled(page);
        const extra = await horizontalOverflow(page);
        if (extra > 0) wide.push(`${name} (${route}) overflows by ${extra}px`);
      }
      expect(wide, wide.join('\n')).toEqual([]);
    });
  }

  test('keyboard: g then i opens the invoice list; ? lists the shortcuts', async () => {
    await page.setViewportSize({ width: 1366, height: 768 });
    await page.goto('/');
    await settled(page);
    await page.keyboard.press('g');
    await page.keyboard.press('i');
    await expect(page).toHaveURL(/\/invoices$/);
    await page.keyboard.press('?');
    const dialog = page.getByRole('dialog', { name: 'Keyboard shortcuts' });
    await expect(dialog).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
  });

  test('keyboard: the skip link is the first stop and moves focus to the content', async () => {
    await page.goto('/invoices');
    await settled(page);
    await page.keyboard.press('Tab');
    const skip = page.getByRole('link', { name: 'Skip to main content' });
    await expect(skip).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/#main$/);
  });

  test('reduced motion switches animations off', async () => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    await settled(page);
    const seconds = await page.evaluate(() => {
      const probe = document.createElement('div');
      probe.className = 'animate-spin';
      document.body.append(probe);
      const value = getComputedStyle(probe).animationDuration;
      probe.remove();
      return parseFloat(value);
    });
    expect(seconds).toBeLessThan(0.01);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
  });
});
