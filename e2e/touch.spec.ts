import { expect, test, type CDPSession, type Page } from '@playwright/test';
import { elements, open } from './helpers';

type Points = readonly (readonly [number, number])[];
const send = (cdp: CDPSession, type: 'touchStart' | 'touchMove' | 'touchEnd', points: Points) =>
  cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) });

async function gesture(page: Page, frames: readonly Points[]): Promise<void> {
  const cdp = await page.context().newCDPSession(page);
  await send(cdp, 'touchStart', frames[0].slice(0, 1));
  if (frames[0].length > 1) await send(cdp, 'touchStart', frames[0]);
  for (const f of frames.slice(1)) await send(cdp, 'touchMove', f);
  await send(cdp, 'touchEnd', []);
}

test('one finger draws', async ({ page }) => {
  await open(page);
  await gesture(page, Array.from({ length: 12 }, (_, i) => [[100 + i * 15, 300 + i * 5]] as const));
  expect(await elements(page)).toMatchObject([{ type: 'stroke' }]);
});

test('two fingers pinch about their centre without leaving ink', async ({ page }) => {
  await open(page);
  const at = () => page.evaluate(() => ({ w: window.inkflow.camera.toWorld({ x: 200, y: 400 }), zoom: window.inkflow.camera.zoom }));
  const before = await at();
  await gesture(page, Array.from({ length: 10 }, (_, i) => [[150 - i * 5, 400], [250 + i * 5, 400]] as const));
  const after = await at();
  expect(after.zoom / before.zoom).toBeCloseTo(1.9, 1);
  expect(after.w.x).toBeCloseTo(before.w.x, 0);
  expect(await elements(page)).toHaveLength(0);
});

test('in pen-only mode a finger pans', async ({ page }) => {
  await open(page);
  await page.evaluate(() => { window.inkflow.options.penOnly = true; window.inkflow.camera.set({ x: 0, y: 0, zoom: 1 }); });
  await gesture(page, Array.from({ length: 6 }, (_, i) => [[100 + i * 10, 300]] as const));
  expect(await page.evaluate(() => window.inkflow.camera.x)).toBeCloseTo(-50, 0);
  expect(await elements(page)).toHaveLength(0);
});

test('toolbars fit a phone and tools work by tap', async ({ page }, info) => {
  await open(page);
  await page.getByRole('button', { name: 'Sticky note' }).tap();
  await page.touchscreen.tap(200, 350);
  await page.keyboard.type('Phone note');
  await page.touchscreen.tap(60, 620);
  expect(await elements(page)).toMatchObject([{ type: 'sticky', text: 'Phone note' }]);
  await page.getByRole('button', { name: 'Pen', exact: true }).tap();
  for (const name of ['Tools', 'Tool options', 'Board']) {
    const box = (await page.getByRole('toolbar', { name, exact: true }).boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize()!.width);
  }
  await page.waitForTimeout(250);
  await page.screenshot({ path: info.outputPath('phone.png') });
});
