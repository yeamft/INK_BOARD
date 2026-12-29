import { existsSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { drag, elements, open } from './helpers';

type Point = readonly [number, number];
const arc = (cx: number, cy: number, rx: number, ry: number, from: number, to: number): Point[] =>
  Array.from({ length: 13 }, (_, i) => {
    const a = ((from + ((to - from) * i) / 12) * Math.PI) / 180;
    return [cx + rx * Math.cos(a), cy + ry * Math.sin(a)];
  });
/** Pen strokes per letter: baseline at 0, small letters 10 high, and the width to advance. */
const LETTERS: Record<string, readonly [number, ...Point[][]]> = {
  a: [13, [...arc(5, -5, 5, 5, -40, -320), [10, -9], [10, 0]]],
  b: [13, [[0, -20], [0, 0], [0, -5], ...arc(5, -5, 5, 5, 180, 540)]],
  d: [13, [...arc(5, -5, 5, 5, -40, -320), [10, -20], [10, 0]]],
  e: [13, [[0, -5], [10, -5], ...arc(5, -5, 5, 5, 0, -310)]],
  g: [13, [...arc(5, -5, 5, 5, -40, -320), [10, -9], [10, 4], ...arc(5, 4, 5, 4, 0, 160)]],
  h: [13, [[0, -20], [0, 0], [0, -5], ...arc(5, -5, 5, 5, 180, 360), [10, 0]]],
  i: [5, [[1, -10], [1, 0]], [[1, -15], [2, -14]]],
  k: [12, [[0, -20], [0, 0]], [[8, -10], [0, -4], [9, 0]]],
  l: [5, [[1, -20], [1, 0]]],
  m: [19, [[0, -10], [0, 0], [0, -6], ...arc(4, -6, 4, 4, 180, 360), [8, 0], [8, -6], ...arc(12, -6, 4, 4, 180, 360), [16, 0]]],
  n: [13, [[0, -10], [0, 0], [0, -5], ...arc(5, -5, 5, 5, 180, 360), [10, 0]]],
  o: [13, arc(5, -5, 5, 5, -90, 270)],
  p: [13, [[0, -10], [0, 9], [0, -5], ...arc(5, -5, 5, 5, 180, 540)]],
  r: [9, [[0, -10], [0, 0], [0, -5], ...arc(5, -5, 5, 5, 180, 300)]],
  S: [15, [...arc(6, -15, 5, 5, -30, -270), ...arc(6, -5, 5, 5, -90, 150)]],
};
async function write(page: Page, text: string, x: number, y: number, size = 1.8): Promise<void> {
  for (const letter of text) {
    const [advance, ...strokes] = LETTERS[letter];
    for (const points of strokes) await drag(page, points.map(([px, py]) => [x + px * size, y + py * size] as const), 2);
    x += advance * size;
  }
}
const turnOn = async (page: Page): Promise<void> => {
  await page.getByRole('button', { name: 'Main menu' }).click();
  await page.getByRole('menuitemcheckbox', { name: 'Handwriting to text' }).click();
};
const contents = async (page: Page) => (await elements(page)).map((el) => ('text' in el ? el.text : el.type));

test('a handwritten list becomes a heading and bullets, a drawing stays, and undo brings the ink back', async ({ page }) => {
  test.skip(!existsSync('public/models'), 'Run `npm run handwriting-model` first.');
  test.slow();
  const away: string[] = [];
  page.on('request', (r) => { if (!/^(http:\/\/localhost|blob:|data:)/.test(r.url())) away.push(r.url()); });
  await open(page);
  await turnOn(page);
  await write(page, 'Shopping', 400, 200);
  await drag(page, [[400, 265], [418, 265]]);
  await write(page, 'milk', 440, 280);
  await drag(page, [[400, 335], [418, 335]]);
  await write(page, 'bread', 440, 350);
  const strokes = (await elements(page)).length;
  // Capitals drawn at nearly the height of small letters are anyone's guess.
  await expect.poll(async () => (await contents(page)).map((t) => t.toLowerCase()), { timeout: 45_000 }).toEqual(['shopping', '• milk\n• bread']);
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  await page.keyboard.press('Control+z');
  expect(await contents(page)).toEqual(Array(strokes).fill('stroke'));

  await drag(page, [[800, 300], [950, 300], [950, 420], [800, 420], [800, 300]]);
  await drag(page, [[850, 330], [900, 390]]);
  await page.waitForTimeout(5000);
  expect(await contents(page)).toEqual(Array(strokes + 2).fill('stroke'));
  expect(away).toEqual([]);
});

test('without the reader installed the setting explains itself and turns off', async ({ page }) => {
  await page.route('**/models/**', (route) => route.fulfill({ contentType: 'text/html', body: '<html></html>' }));
  await open(page);
  await turnOn(page);
  await write(page, 'milk', 400, 300);
  await expect(page.getByText('The handwriting reader is not installed.')).toBeVisible();
  expect(await contents(page)).not.toContain('milk');
  await page.getByRole('button', { name: 'Main menu' }).click();
  await expect(page.getByRole('menuitemcheckbox', { name: 'Handwriting to text' })).not.toBeChecked();
});
