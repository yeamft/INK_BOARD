import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { drag, elements, open, saved } from './helpers';

const PASSWORD = 'correct horse battery';
let n = 0;
const address = (): string => `person-${Date.now()}-${process.pid}-${++n}@example.com`;

async function signUp(page: Page, name: string, email = address()): Promise<string> {
  await page.goto('/sign-up?debug');
  await page.getByLabel('Name').fill(name);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('button', { name: /^Account:/ })).toContainText(name);
  return email;
}

async function signIn(page: Page, email: string): Promise<void> {
  await page.goto('/sign-in?debug');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('button', { name: /^Account:/ })).toBeVisible();
}

const synced = (page: Page) => page.locator('[data-status="saved"][data-sync="idle"]').waitFor({ timeout: 10_000 });
const editorReady = (page: Page) => page.waitForFunction(() => window.inkflow?.renderer);
const box = async (page: Page, x = 400, y = 300) => {
  await page.keyboard.press('r');
  await drag(page, [[x, y], [x + 150, y + 100]]);
  await page.keyboard.press('Escape');
};
const profile = async (browser: Browser): Promise<{ page: Page; context: BrowserContext }> => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  return { context, page: await context.newPage() };
};

test('boards made before signing up move to the account and appear on another device', async ({ page, browser }) => {
  await open(page);
  await box(page);
  await page.getByLabel('Board name').fill('From before');
  await page.keyboard.press('Enter');
  await saved(page);
  await page.goto('/');
  await page.getByRole('link', { name: /Sign in/ }).click();
  await page.getByRole('link', { name: 'Create an account' }).click();
  const email = await signUp(page, 'Ada Lovelace');
  await expect(page.getByRole('article')).toHaveCount(0);
  await page.getByRole('button', { name: 'Move to account' }).click();
  await expect(page.getByRole('article', { name: 'From before' }).first()).toBeVisible();
  await expect(page.getByRole('button', { name: /^Account:/ })).toContainText('Synced');

  const other = await profile(browser);
  await signIn(other.page, email);
  await other.page.getByRole('link', { name: 'Open From before' }).first().click();
  await editorReady(other.page);
  await expect.poll(async () => (await elements(other.page)).length).toBe(1);
  await other.context.close();
});

test('two people edit a shared board; viewers only look', async ({ page, browser }) => {
  const [second, third] = [await profile(browser), await profile(browser)];
  await signUp(page, 'Olga Owner');
  const editorEmail = await signUp(second.page, 'Eddie Editor');
  const viewerEmail = await signUp(third.page, 'Vera Viewer');
  await open(page);
  await box(page);
  await page.getByLabel('Board name').fill('Team board');
  await page.keyboard.press('Enter');
  await synced(page);
  await page.getByRole('button', { name: 'Share' }).click();
  for (const [email, role, name] of [[editorEmail, 'editor', 'Eddie Editor'], [viewerEmail, 'viewer', 'Vera Viewer']]) {
    await page.getByLabel('Email address').fill(email);
    await page.getByLabel('Access for new person').selectOption(role);
    await page.getByRole('button', { name: 'Add' }).click();
    await expect(page.getByRole('listitem', { name })).toBeVisible();
  }
  await page.getByLabel('Email address').fill('nobody@example.com');
  await page.getByRole('button', { name: 'Add' }).click();
  await expect(page.getByRole('alert')).toContainText('Nobody has an account');
  await page.keyboard.press('Escape');

  // Opening the address directly works on a device that has never seen the board.
  for (const p of [second.page, third.page]) {
    await p.goto(page.url());
    await editorReady(p);
    await expect.poll(async () => (await elements(p)).length).toBe(1);
  }
  await box(second.page, 700, 300);
  await synced(second.page);
  const theirs = (await elements(second.page)).at(-1)!.id;
  await expect.poll(async () => (await elements(page)).length, { timeout: 15_000 }).toBe(2);
  // Undo belongs to the person who did the work.
  await page.keyboard.press('Control+z');
  expect((await elements(page)).map((el) => el.id)).toEqual([theirs]);
  await page.keyboard.press('Control+Shift+z');

  const viewer = third.page;
  await expect(viewer.getByText('View only')).toBeVisible();
  await expect(viewer.getByRole('toolbar', { name: 'Tools' })).toBeHidden();
  await expect(viewer.getByRole('button', { name: 'Share' })).toBeHidden();
  const before = await elements(viewer);
  await box(viewer, 300, 500);
  await viewer.keyboard.press('Control+a');
  await viewer.keyboard.press('Delete');
  await viewer.keyboard.press('Control+v');
  expect((await elements(viewer)).length).toBeGreaterThanOrEqual(before.length);
  expect((await elements(viewer)).some((el) => el.y > 450)).toBe(false);

  // Access is withdrawn while the board is open.
  await page.getByRole('button', { name: 'Share' }).click();
  await page.getByRole('button', { name: 'Remove Vera Viewer' }).click();
  await expect(page.getByRole('listitem', { name: 'Vera Viewer' })).toBeHidden();
  await expect(viewer.getByText('This board is no longer available')).toBeVisible({ timeout: 15_000 });
  await second.page.goto('/shared');
  await expect(second.page.getByRole('article', { name: 'Team board' })).toContainText('Olga Owner');
  await Promise.all([second.context.close(), third.context.close()]);
});

test('work done offline uploads after reconnecting', async ({ page, context }) => {
  await signUp(page, 'Off Line');
  await open(page);
  await box(page);
  await synced(page);
  // An idle board asks for news every ten seconds, not in a loop.
  let requests = 0;
  page.on('request', (r) => { if (r.url().includes('/api/')) requests++; });
  await page.waitForTimeout(4000);
  expect(requests).toBeLessThan(5);
  await context.setOffline(true);
  await box(page, 700, 300);
  await expect(page.locator('[data-sync="offline"]')).toBeVisible();
  await expect(page.locator('[data-status="saved"]')).toBeVisible();
  await context.setOffline(false);
  await synced(page);
  const count = await page.evaluate(async () => {
    const response = await fetch(`/api/boards/${location.pathname.split('/').at(-1)}/changes?since=0`);
    return (await response.json() as { upserts: unknown[] }).upserts.length;
  });
  expect(count).toBe(2);
});

test('version history previews and restores', async ({ page }) => {
  await signUp(page, 'Hista Ria');
  await open(page);
  await box(page);
  await synced(page);
  const history = async () => {
    await page.getByRole('button', { name: 'Main menu' }).click();
    await page.getByRole('menuitem', { name: 'Version history' }).click();
  };
  await history();
  await page.getByLabel('Version name').fill('One box');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('button', { name: /One box/ })).toBeVisible();
  await page.keyboard.press('Escape');
  await box(page, 700, 300);
  await box(page, 700, 500);
  await history();
  await page.getByRole('button', { name: /One box/ }).click();
  await expect(page.getByRole('img', { name: 'Preview with 1 objects' })).toBeVisible();
  await page.getByRole('button', { name: 'Restore this version' }).click();
  await expect(page.getByText('Version restored')).toBeVisible();
  await expect.poll(async () => (await elements(page)).length).toBe(1);
  await history();
  await page.getByRole('button', { name: /Before an older version/ }).click();
  await page.getByRole('button', { name: 'Restore this version' }).click();
  await expect.poll(async () => (await elements(page)).length).toBe(3);
});

test('signing out removes the account’s boards from the device', async ({ page }) => {
  const email = await signUp(page, 'Sign Out');
  await open(page);
  await box(page);
  await synced(page);
  await page.goto('/profile');
  await page.getByLabel('Shown to people').fill('New Name');
  await page.getByRole('button', { name: 'Save name' }).click();
  await expect(page.getByRole('button', { name: /^Account:/ })).toContainText('New Name');
  await page.getByRole('button', { name: /^Account:/ }).click();
  await page.getByRole('menuitem', { name: 'Sign out' }).click();
  await expect(page.getByRole('link', { name: /Sign in/ })).toBeVisible();
  await expect(page.getByRole('article')).toHaveCount(0);
  expect(await page.evaluate(async () => (await indexedDB.databases()).map((d) => d.name))).toEqual(['inkflow']);
  await signIn(page, email);
  await page.goto('/boards');
  await expect(page.getByRole('article')).toHaveCount(1);
});

test('forms explain mistakes', async ({ page }) => {
  const email = await signUp(page, 'First');
  await page.context().clearCookies();
  await page.evaluate(() => localStorage.clear());
  await page.goto('/sign-up');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByText('Enter your name.')).toBeVisible();
  await expect(page.getByText('Use at least 10 characters.')).toBeVisible();
  await page.getByLabel('Name').fill('Second');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByText('There is already an account')).toBeVisible();
});
