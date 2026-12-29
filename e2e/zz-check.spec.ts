import { test, type Page } from '@playwright/test';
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
let wob = 0; let seed = 3; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 - 0.5; };
async function write(page: Page, text: string, x: number, y: number, size = 1.8): Promise<void> {
  for (const letter of text) {
    if (letter === ' ') { x += 9 * size; await page.waitForTimeout(200); continue; }
    const [advance, ...strokes] = LETTERS[letter];
    for (const points of strokes) await drag(page, points.map(([px, py]) => [x + px * size - py * wob * 0.3 * size + rnd() * wob * 3, y + py * size + rnd() * wob * 3] as const), 2), await page.waitForTimeout(60);
    x += advance * size;
  }
}
const turnOn = async (page: Page): Promise<void> => {
  await page.getByRole('button', { name: 'Main menu' }).click();
  await page.getByRole('menuitemcheckbox', { name: 'Handwriting to text' }).click();
};
const contents = async (page: Page) => (await elements(page)).map((el) => ('text' in el ? el.text : el.type));


const go = (name: string, f: (p: Page) => Promise<void>) => test(name, async ({ page }) => {
  await open(page); await turnOn(page); await page.keyboard.press('Escape'); await page.waitForTimeout(6000);
  await page.evaluate(() => { const w = window as never as Record<string, unknown[]>; w.log = []; let up = 0; window.addEventListener('pointerup', () => { up = performance.now(); }, true);
    window.inkflow.scene.events.on('change', (cs) => { if (cs.some((c) => c.after?.type === 'text')) w.log.push(Math.round(performance.now() - up)); }); });
  await f(page); await page.waitForTimeout(3000);
  const c = await contents(page);
  console.log('RESULT', name, JSON.stringify(c.filter((x) => x !== 'stroke')), 'ink', c.filter((x) => x === 'stroke').length, 'delay', JSON.stringify(await page.evaluate(() => (window as never as { log: number[] }).log)));
});
go('bring', async (p) => { await write(p, 'bring milk and bread', 200, 250); });
go('small', async (p) => { await write(p, 'bring red pen and book', 200, 250, 0.8); });
go('list', async (p) => { await write(p, 'Shopping', 200, 200); await drag(p, [[200, 265], [218, 265]]); await write(p, 'milk', 240, 280); });
go('wobbly', async (p) => { wob = 1; await write(p, 'good morning', 200, 250, 1.4); });
