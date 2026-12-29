import { expect, test, type Page } from '@playwright/test';
import { drag, elements, open, saved } from './helpers';

const card = (page: Page, name: string) => page.getByRole('article', { name, exact: true });
const menu = async (page: Page, name: string, item: string | RegExp) => {
  await page.getByRole('button', { name: `Actions for ${name}`, exact: true }).first().click();
  await page.getByRole('menuitem', { name: item }).click();
};
const makeBoard = async (page: Page, name: string) => {
  await open(page);
  await page.keyboard.press('r');
  await drag(page, [[400, 300], [600, 400]]);
  await page.getByLabel('Board name').fill(name);
  await page.keyboard.press('Enter');
  await saved(page);
};

test('boards appear on the dashboard with a real preview, and reopen', async ({ page }) => {
  await makeBoard(page, 'Physics');
  await page.getByRole('button', { name: 'Main menu' }).click();
  await page.getByRole('menuitem', { name: 'All boards' }).click();
  await expect(card(page, 'Physics')).toBeVisible();
  const img = card(page, 'Physics').locator('img');
  await expect(img).toBeVisible();
  const inked = await img.evaluate(async (node: HTMLImageElement) => {
    await node.decode();
    const c = document.createElement('canvas');
    [c.width, c.height] = [node.naturalWidth, node.naturalHeight];
    const x = c.getContext('2d')!;
    x.drawImage(node, 0, 0);
    return x.getImageData(0, 0, c.width, c.height).data.filter((v, i) => i % 4 === 0 && v < 100).length;
  });
  expect(inked).toBeGreaterThan(100);
  await page.getByRole('link', { name: 'Open Physics' }).click();
  await page.waitForFunction(() => window.inkflow?.renderer && window.inkflow.scene.size > 0);
  expect(await elements(page)).toHaveLength(1);
});

test('previews catch up after the editor is closed abruptly', async ({ page }) => {
  await makeBoard(page, 'Quick');
  await page.goto('/boards');
  await expect(card(page, 'Quick').locator('img')).toBeVisible();
  const before = await page.evaluate(() => new Promise<number>((done) => {
    indexedDB.open('inkflow').onsuccess = (e) => {
      const db = (e.target as IDBOpenDBRequest).result;
      db.transaction('boards').objectStore('boards').getAll().onsuccess = (r) => { db.close(); done((r.target as IDBRequest).result[0].updatedAt); };
    };
  }));
  // Looking around is not an edit.
  await card(page, 'Quick').getByRole('link').click();
  await page.waitForFunction(() => window.inkflow?.renderer && window.inkflow.scene.size > 0);
  await page.mouse.wheel(0, 200);
  await page.waitForTimeout(1500);
  await page.goto('/boards');
  await expect(card(page, 'Quick')).toBeVisible();
  const after = await page.evaluate(() => new Promise<number>((done) => {
    indexedDB.open('inkflow').onsuccess = (e) => {
      const db = (e.target as IDBOpenDBRequest).result;
      db.transaction('boards').objectStore('boards').getAll().onsuccess = (r) => { db.close(); done((r.target as IDBRequest).result[0].updatedAt); };
    };
  }));
  expect(after).toBe(before);
});

test('rename, duplicate, favorite, folders, trash, undo, restore and delete forever', async ({ page }) => {
  await makeBoard(page, 'Alpha');
  await page.goto('/boards');
  await menu(page, 'Alpha', 'Rename…');
  await page.getByLabel('Name', { exact: true }).fill('Beta');
  await page.keyboard.press('Enter');
  await expect(card(page, 'Beta')).toBeVisible();
  await menu(page, 'Beta', 'Duplicate');
  await expect(card(page, 'Beta copy')).toBeVisible();

  const file = page.waitForEvent('download');
  await menu(page, 'Beta', 'Export .inkflow file');
  expect((await file).suggestedFilename()).toBe('Beta.inkflow');

  await menu(page, 'Beta', 'Add to favorites');
  await page.getByRole('link', { name: 'Favorites' }).click();
  await expect(card(page, 'Beta')).toBeVisible();
  await expect(card(page, 'Beta copy')).toBeHidden();

  await page.getByRole('button', { name: 'New folder' }).click();
  await page.getByLabel('Name', { exact: true }).fill('School');
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'Actions for Beta', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Move to folder' }).click();
  await page.getByRole('menuitemradio', { name: 'School' }).click();
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await page.getByRole('link', { name: 'School' }).click();
  await expect(card(page, 'Beta')).toBeVisible();

  await menu(page, 'Beta', 'Move to trash');
  await expect(card(page, 'Beta')).toBeHidden();
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(card(page, 'Beta')).toBeVisible();
  await menu(page, 'Beta', 'Move to trash');
  await page.getByRole('link', { name: 'Trash' }).click();
  await menu(page, 'Beta', 'Restore');
  await expect(page.getByText('The trash is empty.')).toBeVisible();

  await page.getByRole('link', { name: 'My boards' }).click();
  await menu(page, 'Beta copy', 'Move to trash');
  await page.getByRole('link', { name: 'Trash' }).click();
  await page.getByRole('button', { name: 'Empty trash' }).click();
  await page.getByRole('button', { name: 'Delete forever' }).click();
  await expect(page.getByText('The trash is empty.')).toBeVisible();
  await page.getByRole('link', { name: 'My boards' }).click();
  await expect(page.getByRole('article')).toHaveCount(1);
});

test('search, sorting and list view', async ({ page }) => {
  await makeBoard(page, 'Zebra');
  await makeBoard(page, 'Apple');
  await page.goto('/boards');
  await page.getByLabel('Sort by').selectOption('name');
  await expect(page.getByRole('article').first()).toHaveAccessibleName('Apple');
  await page.getByRole('radio', { name: 'List view' }).click();
  await page.getByLabel('Search boards').fill('zeb');
  await expect(page.getByRole('article')).toHaveCount(1);
  await page.getByLabel('Search boards').fill('nothing');
  await expect(page.getByText('No board matches')).toBeVisible();
});

test('switching boards never mixes their content', async ({ page }) => {
  await makeBoard(page, 'One');
  const one = page.url();
  await makeBoard(page, 'Two');
  await page.keyboard.press('o');
  await drag(page, [[700, 300], [800, 400]]);
  // Leave immediately, before autosave has run.
  await page.getByRole('button', { name: 'Main menu' }).click();
  await page.getByRole('menuitem', { name: 'All boards' }).click();
  await page.getByRole('link', { name: 'Open One' }).first().click();
  await page.waitForFunction(() => window.inkflow?.renderer && window.inkflow.scene.size > 0);
  expect(page.url()).toBe(one);
  await expect(page.getByLabel('Board name')).toHaveValue('One');
  expect(await elements(page)).toHaveLength(1);
  await page.goBack();
  await page.getByRole('link', { name: 'Open Two' }).first().click();
  await expect(page.getByLabel('Board name')).toHaveValue('Two');
  await expect.poll(async () => (await elements(page)).length).toBe(2);
});

test('templates create editable boards', async ({ page }) => {
  await page.goto('/templates?debug');
  await expect(page.locator('main button canvas')).toHaveCount(18);
  await page.getByRole('button', { name: /^Kanban/ }).click();
  await page.waitForURL(/\/board\//);
  await page.waitForFunction(() => window.inkflow?.renderer && window.inkflow.scene.size > 0);
  await expect(page.getByLabel('Board name')).toHaveValue('Kanban');
  // The whole board is in view, clear of the edges.
  const [a, b] = await page.evaluate(() => {
    const e = window.inkflow;
    const all = e.scene.all();
    return [
      e.camera.toScreen({ x: Math.min(...all.map((el) => el.x)), y: Math.min(...all.map((el) => el.y)) }),
      e.camera.toScreen({ x: Math.max(...all.map((el) => el.x + el.w)), y: Math.max(...all.map((el) => el.y + el.h)) }),
    ];
  });
  expect(Math.min(a.x, a.y, 1280 - b.x, 800 - b.y)).toBeGreaterThan(80);
  expect(Math.min(a.x, a.y)).toBeLessThan(110);
  const types = new Set((await elements(page)).map((el) => el.type));
  expect(types).toEqual(new Set(['text', 'shape', 'sticky']));
});

test('missing and trashed boards explain themselves', async ({ page }) => {
  await page.goto('/board/nope');
  await expect(page.getByText('This board does not exist')).toBeVisible();
  await makeBoard(page, 'Gone');
  const url = page.url();
  await page.goto('/boards');
  await menu(page, 'Gone', 'Move to trash');
  await expect(page.getByText('moved to trash')).toBeVisible();
  await page.goto(url);
  await page.getByRole('button', { name: 'Restore board' }).click();
  await expect(page.getByLabel('Board name')).toHaveValue('Gone');
});
