import { expect, test, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { drag, elements, open } from './helpers';

const RED = 'iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAIAAAACUFjqAAAAEklEQVR4nGP4z8CAB+GTG8HSALfKY52fTcuYAAAAAElFTkSuQmCC';

const dropFile = (page: Page, base64: string, name: string, type: string) => page.evaluate(([base64, name, type]) => {
  const transfer = new DataTransfer();
  transfer.items.add(new File([Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))], name, { type }));
  for (const event of ['dragenter', 'dragover', 'drop']) window.dispatchEvent(new DragEvent(event, { dataTransfer: transfer, clientX: 600, clientY: 400, cancelable: true }));
}, [base64, name, type]);

async function download(page: Page, format: string): Promise<Buffer> {
  await page.getByRole('button', { name: 'Export' }).click();
  await page.getByRole('radio', { name: format, exact: true }).click();
  const event = page.waitForEvent('download');
  await page.getByRole('button', { name: `Download ${format}` }).click();
  return readFile(await (await event).path());
}

const pixel = (page: Page, x: number, y: number) => page.evaluate(([x, y]) => {
  window.inkflow.renderer!.flush();
  return [...document.querySelector<HTMLCanvasElement>('.canvas-host canvas')!.getContext('2d')!.getImageData(x, y, 1, 1).data.slice(0, 3)];
}, [x, y]);

test('dropped images render, survive refresh and travel inside .inkflow files', async ({ page }) => {
  await open(page);
  await dropFile(page, RED, 'red.png', 'image/png');
  await expect.poll(async () => (await elements(page)).length).toBe(1);
  await page.keyboard.press('Escape');
  await expect.poll(() => pixel(page, 600, 400)).toEqual([255, 0, 0]);
  await page.locator('[data-status="saved"]').waitFor();
  await page.reload();
  await page.waitForFunction(() => window.inkflow?.renderer);
  await expect.poll(() => pixel(page, 600, 400)).toEqual([255, 0, 0]);

  const file = await download(page, 'InkFlow');
  expect([file[0], file[1]]).toEqual([0x1f, 0x8b]);
  // Open it in a browser profile that has never seen the image.
  const other = await page.context().browser()!.newContext();
  const fresh = await other.newPage();
  // Listening from the start: enabling interception later races with the click.
  const chooser = fresh.waitForEvent('filechooser', { timeout: 15_000 });
  await fresh.goto(new URL('/new?debug', page.url()).href);
  await fresh.waitForFunction(() => window.inkflow?.renderer);
  await fresh.keyboard.press('Control+o');
  await (await chooser).setFiles({ name: 'board.inkflow', mimeType: '', buffer: file });
  await expect.poll(async () => (await elements(fresh)).length).toBe(1);
  await fresh.evaluate(() => { window.inkflow.stopFlight(); window.inkflow.camera.set({ x: 0, y: 0, zoom: 1 }); });
  await expect.poll(() => pixel(fresh, 600, 400)).toEqual([255, 0, 0]);
  await other.close();
});

test('unsupported files are refused politely', async ({ page }) => {
  await open(page);
  await dropFile(page, btoa('hello'), 'notes.docx', 'application/msword');
  await expect(page.getByText('“notes.docx” is not supported')).toBeVisible();
  await dropFile(page, btoa('not a pdf'), 'broken.pdf', 'application/pdf');
  await expect(page.getByText('could not be read as a PDF')).toBeVisible();
});

test('frames export to a multi-page PDF that can be imported and annotated', async ({ page }) => {
  await open(page);
  for (const x of [200, 600]) {
    await page.keyboard.press('f');
    await drag(page, [[x, 200], [x + 300, 400]]);
    await page.keyboard.press('Escape');
  }
  await page.getByRole('button', { name: 'Export' }).click();
  await page.getByRole('radio', { name: 'PDF' }).click();
  await page.getByLabel('Content').selectOption('frames');
  const event = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download PDF' }).click();
  const pdf = await readFile(await (await event).path());

  await open(page);
  await dropFile(page, pdf.toString('base64'), 'lecture.pdf', 'application/pdf');
  await expect.poll(async () => (await elements(page)).length, { timeout: 15_000 }).toBe(4);
  const pages = await elements(page);
  expect(pages.map((el) => [el.type, el.locked])).toEqual([['frame', false], ['image', true], ['frame', false], ['image', true]]);
  expect(pages[0]).toMatchObject({ name: 'lecture, page 1', w: 300, h: 200 });

  // Ink on the page moves with it; the page picture stays locked in place.
  await page.waitForTimeout(400);
  await page.keyboard.press('p');
  const c = await page.evaluate(() => { const f = window.inkflow.scene.all()[0]; return window.inkflow.camera.toScreen({ x: f.x + 100, y: f.y + 100 }); });
  await drag(page, [[c.x, c.y], [c.x + 40, c.y + 20]]);
  await page.evaluate(() => {
    const e = window.inkflow;
    e.setTool('select');
    e.setSelection([e.scene.all()[0].id]);
    e.nudge(0, 50);
  });
  const after = await elements(page);
  expect(after[1].y).toBeCloseTo(pages[1].y + 50);
  expect(after[4]).toMatchObject({ type: 'stroke', color: '#18181B' });
  expect(after[3].y).toBeCloseTo(pages[3].y);
});

test('SVG export looks like the canvas', async ({ page }) => {
  await page.goto('/templates?debug');
  await page.getByRole('button', { name: /^Software architecture/ }).click();
  await page.waitForFunction(() => window.inkflow?.renderer && window.inkflow.scene.size > 0);
  const [svg, png] = [await download(page, 'SVG'), await download(page, 'PNG')];
  const difference = await page.evaluate(async ([svg, png]) => {
    const size = [600, 460] as const;
    const read = async (src: string) => {
      const img = new Image();
      img.src = src;
      await img.decode();
      const c = document.createElement('canvas');
      [c.width, c.height] = size;
      const x = c.getContext('2d')!;
      x.drawImage(img, 0, 0, ...size);
      return x.getImageData(0, 0, ...size).data;
    };
    const [a, b] = [await read(`data:image/svg+xml;base64,${svg}`), await read(`data:image/png;base64,${png}`)];
    let sum = 0;
    for (let i = 0; i < a.length; i++) sum += Math.abs(a[i] - b[i]);
    return sum / a.length;
  }, [svg.toString('base64'), png.toString('base64')]);
  expect(difference).toBeLessThan(4);
});

test('an area picked on the canvas exports at its exact size', async ({ page }) => {
  await open(page);
  await page.keyboard.press('r');
  await drag(page, [[300, 300], [700, 500]]);
  await page.getByRole('button', { name: 'Export' }).click();
  await page.getByRole('button', { name: 'Choose an area' }).click();
  await drag(page, [[250, 250], [450, 350]]);
  await expect(page.getByLabel('Content')).toHaveValue('region');
  const event = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download PNG' }).click();
  const png = await readFile(await (await event).path());
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([400, 200]);
});

test('lasso, smart guides, locking and the layers panel', async ({ page }) => {
  await open(page);
  for (const [x, y] of [[300, 200], [600, 300]]) {
    await page.keyboard.press('r');
    await drag(page, [[x, y], [x + 100, y + 80]]);
    await page.keyboard.press('Escape');
  }
  // Drag the second box so its top nearly lines up with the first.
  await page.mouse.click(600, 340);
  await page.mouse.move(650, 340);
  await page.mouse.down();
  await page.mouse.move(655, 243, { steps: 5 });
  expect(await page.evaluate(() => (window.inkflow.toolById('select') as unknown as { guides: unknown[] }).guides.length)).toBeGreaterThan(0);
  await page.mouse.up();
  let [a, b] = await elements(page);
  expect(b.y).toBeCloseTo(a.y);

  await page.keyboard.press('q');
  await drag(page, [[270, 170], [430, 170], [430, 310], [270, 310], [270, 175]]);
  expect(await page.evaluate(() => [...window.inkflow.selection])).toEqual([a.id]);

  await page.getByRole('button', { name: 'Layers', exact: true }).click();
  const layers = page.getByRole('option');
  await expect(layers).toHaveCount(2);
  await layers.nth(1).hover();
  await layers.nth(1).getByRole('button', { name: /^Lock/ }).click();
  await page.keyboard.press('Escape');
  await page.mouse.click(300, 240);
  expect(await page.evaluate(() => window.inkflow.selection.size)).toBe(0);
  await page.mouse.click(300, 240, { button: 'right' });
  await page.getByRole('menuitem', { name: 'Unlock' }).click();
  expect((await elements(page))[0].locked).toBe(false);

  // Reorder by dragging the front row below the back one.
  const [first, second] = [await layers.nth(0).boundingBox(), await layers.nth(1).boundingBox()];
  await drag(page, [[first!.x + 60, first!.y + 16], [second!.x + 60, second!.y + 30]]);
  [a, b] = [b, a];
  expect((await elements(page)).map((el) => el.id)).toEqual([a.id, b.id]);
  await layers.nth(0).hover();
  await layers.nth(0).getByRole('button', { name: /^Hide/ }).click();
  expect((await elements(page))[1].hidden).toBe(true);
});

test('the arrange panel edits exact geometry', async ({ page }) => {
  await open(page);
  await page.keyboard.press('r');
  await drag(page, [[300, 300], [400, 380]]);
  await page.getByRole('button', { name: 'Arrange', exact: true }).click();
  await page.getByLabel('Width').fill('250');
  await page.keyboard.press('Enter');
  await page.getByLabel('Rotation').fill('90');
  await page.keyboard.press('Enter');
  const [el] = await elements(page);
  expect(el).toMatchObject({ w: 250, h: 80 });
  expect(el.rotation).toBeCloseTo(Math.PI / 2);
});
