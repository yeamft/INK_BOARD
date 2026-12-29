import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { drag, elements, open, saved } from './helpers';

test('shapes and arrows: create, move, resize, rotate, undo and redo', async ({ page }) => {
  await open(page);
  await page.keyboard.press('r');
  await drag(page, [[400, 300], [600, 400]]);
  await page.keyboard.press('a');
  await drag(page, [[700, 300], [800, 380]]);
  let [box, arrow] = await elements(page);
  expect(box).toMatchObject({ type: 'shape', w: 200, h: 100 });
  expect(arrow).toMatchObject({ type: 'line', w: 100, h: 80, endHead: 'arrow' });

  await page.mouse.click(500, 300); // the outline
  await drag(page, [[500, 350], [550, 390]]); // inside the selection
  [box] = await elements(page);
  expect([box.w, box.h]).toEqual([200, 100]);
  const moved = await page.evaluate(() => window.inkflow.camera.toScreen(window.inkflow.scene.all()[0]));
  expect(moved).toEqual({ x: 450, y: 340 });

  await drag(page, [[657, 447], [697, 467]]); // bottom-right handle
  [box] = await elements(page);
  expect([box.w, box.h]).toEqual([240, 120]);

  await page.keyboard.down('Shift');
  await drag(page, [[570, 490], [450, 400]], 12); // rotation handle, a quarter turn
  await page.keyboard.up('Shift');
  [box] = await elements(page);
  expect(box.rotation).toBeCloseTo(Math.PI / 2, 5);

  const final = JSON.stringify(await elements(page));
  for (let i = 0; i < 5; i++) await page.keyboard.press('Control+z');
  expect(await elements(page)).toHaveLength(0);
  for (let i = 0; i < 5; i++) await page.keyboard.press('Control+Shift+z');
  expect(JSON.stringify(await elements(page))).toBe(final);
});

test('lines bend from their middle handle', async ({ page }) => {
  await open(page);
  await page.keyboard.press('l');
  await drag(page, [[400, 300], [600, 300]]);
  await drag(page, [[500, 300], [500, 360]]);
  const [el] = await elements(page);
  expect(el).toMatchObject({ type: 'line', endHead: 'none' });
  expect(el.type === 'line' && Math.abs(el.bend)).toBeCloseTo(60, 0);
});

test('typing never triggers shortcuts, and edited text renders where it was typed', async ({ page }) => {
  await open(page);
  await page.keyboard.press('t');
  await page.mouse.click(400, 300);
  await page.keyboard.type('vector pen');
  expect(await page.evaluate(() => window.inkflow.tool)).toBe('select');
  const clip = { x: 395, y: 280, width: 200, height: 40 };
  const textarea = page.getByLabel('Edit text');
  await textarea.evaluate((n) => { n.style.caretColor = 'transparent'; });
  const inkBox = async () => {
    const png = (await page.screenshot({ clip })).toString('base64');
    return page.evaluate(async (src) => {
      const img = new Image();
      img.src = `data:image/png;base64,${src}`;
      await img.decode();
      const c = document.createElement('canvas');
      [c.width, c.height] = [img.width, img.height];
      const x = c.getContext('2d')!;
      x.drawImage(img, 0, 0);
      const { data } = x.getImageData(0, 0, c.width, c.height);
      let [l, t, r, b] = [1e9, 1e9, 0, 0];
      for (let i = 0; i < data.length; i += 4) {
        if (data[i] > 90 || data[i + 2] > 90) continue;
        const [px, py] = [(i / 4) % c.width, Math.floor(i / 4 / c.width)];
        [l, t, r, b] = [Math.min(l, px), Math.min(t, py), Math.max(r, px), Math.max(b, py)];
      }
      return [l, t, r, b];
    }, png);
  };
  const typing = await inkBox();
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  const rendered = await inkBox();
  typing.forEach((v, i) => expect(Math.abs(v - rendered[i]), `${typing} vs ${rendered}`).toBeLessThanOrEqual(1));
  expect(await elements(page)).toMatchObject([{ type: 'text', text: 'vector pen' }]);
});

test('sticky notes and shape labels are editable', async ({ page }) => {
  await open(page);
  await page.keyboard.press('n');
  await page.mouse.click(400, 300);
  await page.keyboard.type('First idea');
  await page.keyboard.press('Escape');
  await page.keyboard.press('r');
  await drag(page, [[600, 300], [800, 400]]);
  await page.mouse.dblclick(700, 350);
  await page.keyboard.type('Service');
  await page.mouse.click(1000, 600);
  expect(await elements(page)).toMatchObject([{ type: 'sticky', text: 'First idea' }, { type: 'shape', text: 'Service' }]);
  await page.mouse.dblclick(400, 300);
  await page.keyboard.type('Second idea');
  await page.keyboard.press('Escape');
  expect((await elements(page))[0]).toMatchObject({ text: 'Second idea' });
});

test('work survives a refresh, even one right after drawing', async ({ page }) => {
  await open(page);
  await drag(page, [[300, 300], [500, 340]]);
  await page.getByLabel('Board name').fill('Lecture notes');
  await page.keyboard.press('Enter');
  await saved(page);
  await page.evaluate(() => window.inkflow.camera.set({ x: 40, y: 50, zoom: 1.5 }));
  await drag(page, [[300, 400], [500, 440]]);
  const before = JSON.stringify(await elements(page));
  await page.reload(); // within the autosave delay
  await page.waitForFunction(() => window.inkflow?.renderer);
  expect(JSON.stringify(await elements(page))).toBe(before);
  await expect(page.getByLabel('Board name')).toHaveValue('Lecture notes');
  expect(await page.evaluate(() => window.inkflow.camera.current)).toEqual({ x: 40, y: 50, zoom: 1.5 });
});

test('navigation: wheel, ctrl+wheel, space drag and middle button', async ({ page }) => {
  await open(page);
  const camera = () => page.evaluate(() => window.inkflow.camera.current);
  await page.evaluate(() => window.inkflow.camera.set({ x: 0, y: 0, zoom: 1 }));
  await page.mouse.move(400, 300);
  await page.mouse.wheel(30, 100);
  expect(await camera()).toEqual({ x: 30, y: 100, zoom: 1 });
  const world = () => page.evaluate(() => window.inkflow.camera.toWorld({ x: 400, y: 300 }));
  const anchor = await world();
  await page.keyboard.down('Control');
  await page.mouse.wheel(0, -200);
  await page.keyboard.up('Control');
  expect((await camera()).zoom).toBeGreaterThan(1.2);
  expect((await world()).x).toBeCloseTo(anchor.x, 6);
  await page.evaluate(() => window.inkflow.camera.set({ x: 0, y: 0, zoom: 1 }));
  await page.keyboard.down('Space');
  await drag(page, [[400, 300], [450, 320]]);
  await page.keyboard.up('Space');
  expect(await camera()).toEqual({ x: -50, y: -20, zoom: 1 });
  await page.mouse.move(400, 300);
  await page.mouse.down({ button: 'middle' });
  await page.mouse.move(390, 290);
  await page.mouse.up({ button: 'middle' });
  expect(await camera()).toEqual({ x: -40, y: -10, zoom: 1 });
  expect(await elements(page)).toHaveLength(0);
});

test('every documented shortcut works', async ({ page }) => {
  await open(page);
  const tool = () => page.evaluate(() => window.inkflow.tool);
  for (const [key, id] of [['v', 'select'], ['h', 'hand'], ['p', 'pen'], ['m', 'highlighter'], ['e', 'eraser'], ['t', 'text'], ['n', 'sticky'], ['r', 'shape'], ['o', 'shape'], ['l', 'line'], ['a', 'arrow']]) {
    await page.keyboard.press(key);
    expect(await tool()).toBe(id);
  }
  await page.keyboard.press('r');
  await drag(page, [[300, 300], [400, 400]]);
  await page.keyboard.press('Control+d');
  expect(await elements(page)).toHaveLength(2);
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Control+g');
  expect((await elements(page)).every((el) => el.groups.length === 1)).toBe(true);
  await page.keyboard.press('Control+c');
  await page.keyboard.press('Control+v');
  expect(await elements(page)).toHaveLength(4);
  await page.keyboard.press('Control+Shift+g');
  expect((await elements(page)).filter((el) => el.groups.length === 0)).toHaveLength(2);
  await page.keyboard.press('Delete');
  expect(await elements(page)).toHaveLength(2);
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Control+x');
  expect(await elements(page)).toHaveLength(0);
  await page.keyboard.press('Control+v');
  expect(await elements(page)).toHaveLength(2);

  await page.keyboard.press('Control+s');
  await expect(page.getByText('Saved on this device.')).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('toolbar', { name: 'Tools' })).toBeHidden();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('toolbar', { name: 'Tools' })).toBeVisible();
  await page.keyboard.press('Control+k');
  await page.keyboard.type('zoom to 100');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog')).toBeHidden();
  await page.keyboard.press('Escape');
  await page.keyboard.press('Shift+?');
  await expect(page.getByRole('dialog', { name: 'Keyboard shortcuts' })).toBeVisible();
});

test('escape cancels a drag and leaves nothing to undo', async ({ page }) => {
  await open(page);
  await page.keyboard.press('r');
  await drag(page, [[300, 300], [400, 400]]);
  const before = JSON.stringify(await elements(page));
  await page.mouse.move(350, 350);
  await page.mouse.down();
  await page.mouse.move(500, 500, { steps: 4 });
  await page.keyboard.press('Escape');
  await page.mouse.move(600, 500);
  await page.mouse.up();
  expect(JSON.stringify(await elements(page))).toBe(before);
  await page.keyboard.press('Control+z');
  expect(await elements(page)).toHaveLength(0);
});

test('exports PNG and JSON, and reopens the JSON', async ({ page }) => {
  // Playwright needs a moment to start intercepting file dialogs, so ask before anything else.
  page.on('filechooser', () => {});
  await open(page);
  await page.keyboard.press('o');
  await drag(page, [[300, 300], [500, 400]]);
  await page.keyboard.press('Escape');
  const before = JSON.stringify(await elements(page));

  await page.getByRole('button', { name: 'Export' }).click();
  await page.getByRole('radio', { name: 'Transparent' }).click();
  const png = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download PNG' }).click();
  const bytes = await readFile(await (await png).path());
  expect(bytes.subarray(1, 4).toString()).toBe('PNG');
  // 200x100 plus outline and padding, at 2x.
  expect([bytes.readUInt32BE(16), bytes.readUInt32BE(20)]).toEqual([532, 332]);

  await page.getByRole('button', { name: 'Export' }).click();
  await page.getByRole('radio', { name: 'JSON' }).click();
  const json = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download JSON' }).click();
  const path = await (await json).path();
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Delete');
  const chooser = page.waitForEvent('filechooser');
  await page.keyboard.press('Control+o');
  await (await chooser).setFiles({ name: 'board.json', mimeType: 'application/json', buffer: await readFile(path) });
  await expect(page.getByText(/^Opened/)).toBeVisible();
  expect(await elements(page)).toEqual(JSON.parse(before));
});

test('style changes, context menu and dark mode', async ({ page }) => {
  await open(page);
  await page.keyboard.press('r');
  await drag(page, [[400, 300], [600, 400]]);
  await page.getByRole('button', { name: 'Fill' }).click();
  await page.getByRole('button', { name: 'Pale green' }).click();
  await page.keyboard.press('Escape');
  expect((await elements(page))[0]).toMatchObject({ fill: '#D1FAE5' });
  await page.mouse.click(500, 350, { button: 'right' });
  await page.getByRole('menuitem', { name: /Duplicate/ }).click();
  expect(await elements(page)).toHaveLength(2);
  await page.getByRole('button', { name: 'Main menu' }).click();
  await page.getByRole('menuitem', { name: 'Appearance' }).click();
  await page.getByRole('menuitemradio', { name: 'Dark' }).click();
  await expect(page.locator('html')).toHaveClass(/dark/);
});
