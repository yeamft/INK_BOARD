import { test } from '@playwright/test';
import { open } from './helpers';

/** Reports CPU time per rendered frame. Run with `npm run bench`. */
test('10,000 objects @bench', async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await open(page);
  const rows = await page.evaluate(async () => {
    const e = window.inkflow;
    const N = 10_000;
    const base = { rotation: 0, opacity: 1, groups: [], locked: false, hidden: false };
    const type = { font: 'sans', fontSize: 18, bold: false, italic: false, underline: false, strike: false, align: 'center', textColor: 'auto' } as const;
    const els = Array.from({ length: N }, (_, i) => {
      const [x, y] = [(i % 125) * 180, Math.floor(i / 125) * 140];
      const common = { ...base, id: `b${i}`, z: i + 1, x, y };
      if (i % 5 === 3) return { ...common, type: 'shape' as const, shape: 'rounded' as const, w: 140, h: 90, stroke: 'auto', fill: '#E0E7FF', strokeWidth: 2, dash: 'solid' as const, flipY: false, ...type, text: `Node ${i}` };
      if (i % 5 === 4) return { ...common, type: 'sticky' as const, w: 110, h: 110, color: '#FDE68A', text: `Note ${i}`, font: 'sans' as const, align: 'center' as const };
      const points = Array.from({ length: 60 }, (_, k) => [k * 2.3, 40 + Math.sin(k / 4 + i) * 30, 0.4 + 0.3 * Math.sin(k / 9)]).flat();
      return { ...common, type: 'stroke' as const, w: 136, h: 80, brush: 'fountain' as const, color: 'auto', size: 4, smoothing: 0.5, sensitivity: 0.5, taperStart: true, taperEnd: true, points };
    });
    const out: Record<string, string>[] = [];
    // Presented frame intervals show dropped frames; CPU time shows headroom.
    const measure = async (name: string, frames: number, step: (i: number) => void) => {
      const cpu: number[] = [], gaps: number[] = [];
      let last = await new Promise<number>(requestAnimationFrame);
      for (let i = 0; i < frames; i++) {
        const t0 = performance.now();
        step(i);
        e.renderer!.flush();
        cpu.push(performance.now() - t0);
        const now = await new Promise<number>(requestAnimationFrame);
        gaps.push(now - last);
        last = now;
      }
      const at = (a: number[], q: number) => [...a].sort((x, y) => x - y)[Math.floor((a.length - 1) * q)].toFixed(1);
      out.push({ scenario: name, cpuP50: at(cpu, 0.5), cpuP95: at(cpu, 0.95), frameP50: at(gaps, 0.5), frameP95: at(gaps, 0.95) });
    };
    const t = performance.now();
    e.load(els, { x: 0, y: 0, zoom: 1 });
    e.renderer!.flush();
    out.push({ scenario: 'load + first paint (once)', cpuP50: (performance.now() - t).toFixed(0), cpuP95: '', frameP50: '', frameP95: '' });
    e.setTool('select');
    await measure('pan at 100%', 90, () => e.camera.panBy(-17, -9));
    await measure('zoom around 100%', 90, (i) => e.camera.zoomAt({ x: 960, y: 540 }, 1 + Math.sin(i / 10) * 0.4));
    e.setSelection(['b130']);
    await measure('drag one object at 100%', 60, () => e.nudge(2, 1));
    e.camera.set({ x: 0, y: 0, zoom: 0.08 });
    await measure('full redraw, all 10k visible', 20, () => e.renderer!.invalidateAll());
    await measure('pan, all 10k visible', 90, () => e.camera.panBy(-5, -3));
    await measure('zoom, all 10k visible', 90, (i) => e.camera.zoomAt({ x: 960, y: 540 }, 0.08 * (1 + Math.sin(i / 10) * 0.3)));
    await measure('drag one object, all visible', 60, () => e.nudge(20, 10));
    e.selectAll();
    await measure('drag all 10k objects', 20, () => e.nudge(20, 10));
    const h = performance.now();
    for (let i = 0; i < 1000; i++) e.hit({ x: (i * 37) % 22000, y: (i * 91) % 11000 }, 6);
    out.push({ scenario: 'hit test (each)', cpuP50: ((performance.now() - h) / 1000).toFixed(3), cpuP95: '', frameP50: '', frameP95: '' });
    return out;
  });
  console.table(rows);
});
