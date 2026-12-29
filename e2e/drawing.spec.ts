import { expect, test } from '@playwright/test';
import { drag, elements, open } from './helpers';

test('opens ready to write, and ink lands under the pointer', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await open(page);
  await drag(page, [[300, 300], [500, 340], [600, 260]]);
  const [el] = await elements(page);
  expect(el.type).toBe('stroke');
  expect(errors).toEqual([]);
});

for (const zoom of [0.05, 0.5, 1, 6, 32]) {
  test(`coordinates are exact at ${zoom * 100}% zoom`, async ({ page }) => {
    await open(page);
    await page.evaluate((zoom) => {
      const e = window.inkflow;
      e.camera.set({ x: 1234.5, y: -987.6, zoom });
      e.setStyles({ ...e.styles, pen: { ...e.styles.pen, brush: 'marker', size: 10 / zoom, stabilization: 0 } });
    }, zoom);
    await drag(page, [[400, 300], [700, 300], [700, 500]], 30);
    const result = await page.evaluate(() => {
      const e = window.inkflow;
      e.renderer!.flush();
      const el = e.scene.all()[0];
      if (el.type !== 'stroke') throw new Error('expected a stroke');
      const n = el.points.length;
      const at = (i: number) => e.camera.toScreen({ x: el.x + el.points[i], y: el.y + el.points[i + 1] });
      const canvas = document.querySelector<HTMLCanvasElement>('.canvas-host canvas')!;
      const dark = (x: number, y: number) => canvas.getContext('2d')!.getImageData(x, y, 1, 1).data[0] < 80;
      return { start: at(0), end: at(n - 3), on: [dark(550, 300), dark(700, 400)], off: [dark(550, 312), dark(688, 400)] };
    });
    expect(Math.abs(result.start.x - 400) + Math.abs(result.start.y - 300)).toBeLessThan(0.5);
    expect(Math.abs(result.end.x - 700) + Math.abs(result.end.y - 500)).toBeLessThan(1);
    expect(result.on).toEqual([true, true]);
    expect(result.off).toEqual([false, false]);
  });
}

test('stylus pressure changes line width and turns on pen-only mode', async ({ page }) => {
  await open(page);
  const widths = await page.evaluate(() => {
    const host = document.querySelector('.canvas-host')!;
    const fire = (type: string, x: number, y: number, pressure: number) =>
      host.dispatchEvent(new PointerEvent(type, { pointerId: 9, pointerType: 'pen', clientX: x, clientY: y, pressure, buttons: pressure ? 1 : 0, bubbles: true, cancelable: true }));
    const measure = (y: number, pressure: number) => {
      fire('pointerdown', 300, y, pressure);
      for (let x = 305; x <= 500; x += 5) fire('pointermove', x, y, pressure);
      fire('pointerup', 500, y, 0);
      window.inkflow.renderer!.flush();
      const column = document.querySelector<HTMLCanvasElement>('.canvas-host canvas')!.getContext('2d')!.getImageData(400, y - 15, 1, 30).data;
      return Array.from({ length: 30 }, (_, i) => column[i * 4]).filter((v) => v < 128).length;
    };
    const { inkflow: e } = window;
    e.setStyles({ ...e.styles, pen: { ...e.styles.pen, size: 12, sensitivity: 1 } });
    return [measure(300, 0.1), measure(400, 0.95)];
  });
  expect(widths[1]).toBeGreaterThan(widths[0] * 2);
  await expect(page.getByText('Stylus detected')).toBeVisible();
  expect(await page.evaluate(() => window.inkflow.options.penOnly)).toBe(true);
});

test('eraser modes: whole stroke, part of a stroke, any object', async ({ page }) => {
  await open(page);
  await drag(page, [[300, 300], [700, 300]], 20);
  await page.keyboard.press('r');
  await drag(page, [[300, 400], [700, 500]]);

  await page.keyboard.press('e');
  await page.getByRole('button', { name: 'Erase parts of strokes' }).click();
  await drag(page, [[500, 250], [500, 450]]);
  expect((await elements(page)).map((el) => el.type).sort()).toEqual(['shape', 'stroke', 'stroke']);

  await page.getByRole('button', { name: 'Erase whole strokes' }).click();
  await drag(page, [[400, 250], [400, 450]]);
  expect((await elements(page)).map((el) => el.type).sort()).toEqual(['shape', 'stroke']);

  await page.getByRole('button', { name: 'Erase any object' }).click();
  await drag(page, [[600, 250], [600, 450]]);
  expect(await elements(page)).toHaveLength(0);

  for (let i = 0; i < 3; i++) await page.keyboard.press('Control+z');
  expect(await elements(page)).toHaveLength(2);
});

test('incremental repainting leaves no stale or missing pixels', async ({ page }) => {
  await open(page);
  await drag(page, [[200, 200], [600, 420], [300, 500]]);
  await page.keyboard.press('m');
  await drag(page, [[180, 300], [640, 320]]);
  await page.keyboard.press('o');
  await drag(page, [[350, 250], [560, 460]]);
  await page.keyboard.press('Escape');
  const mismatches = await page.evaluate(async () => {
    const e = window.inkflow;
    const canvas = document.querySelector<HTMLCanvasElement>('.canvas-host canvas')!;
    const pixels = () => canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data;
    const check = () => {
      e.renderer!.flush();
      const a = pixels().slice();
      e.renderer!.invalidateAll();
      e.renderer!.flush();
      const b = pixels();
      // Anti-aliasing varies by a few levels on isolated edge pixels when a clip is
      // active; stale or missing content differs strongly or over an area.
      let strong = 0, slight = 0;
      for (let i = 0; i < a.length; i += 4) {
        const d = Math.abs(a[i] - b[i]);
        if (d > 64) strong++;
        else if (d > 2) slight++;
      }
      return { strong, slight };
    };
    const out: { strong: number; slight: number }[] = [];
    for (const [dx, dy] of [[13, 0], [0, -27.4], [-101.3, 55.7], [3, 3]]) {
      e.camera.panBy(dx, dy);
      out.push(check());
    }
    e.selectAll();
    for (let i = 0; i < 4; i++) {
      e.nudge(7.3, -4.1);
      out.push(check());
    }
    e.undo();
    out.push(check());
    return out;
  });
  expect(mismatches.every((m) => m.strong === 0 && m.slight < 60), JSON.stringify(mismatches)).toBe(true);
});
