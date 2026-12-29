import type { Page } from '@playwright/test';
import type { Engine } from '../src/engine/engine';

declare global {
  interface Window { inkflow: Engine }
}

export async function open(page: Page): Promise<void> {
  await page.goto('/new?debug');
  await page.waitForURL(/\/board\//);
  await page.locator('.canvas-host canvas').first().waitFor();
  await page.waitForFunction(() => Boolean(window.inkflow) && window.inkflow.renderer !== null);
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
}

export async function drag(page: Page, points: readonly (readonly [number, number])[], steps = 8): Promise<void> {
  await page.mouse.move(...points[0]);
  await page.mouse.down();
  for (const p of points.slice(1)) await page.mouse.move(...p, { steps });
  await page.mouse.up();
}

export const elements = (page: Page) => page.evaluate(() => window.inkflow.scene.all().map((el) => ({ ...el })));
export const saved = (page: Page) => page.locator('[data-status="saved"]').waitFor();
