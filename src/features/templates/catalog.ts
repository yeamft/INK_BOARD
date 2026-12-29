import type { Background, Color, InkElement } from '@/types/document';
import { Sketch } from './sketch';

export type TemplateCategory = 'Think' | 'Plan' | 'Build' | 'Teach and present';

export interface Template {
  readonly id: string;
  readonly name: string;
  readonly hint: string;
  readonly category: TemplateCategory;
  readonly background: Background;
  readonly build: () => InkElement[];
}

const INDIGO = '#6366F1', SKY = '#0EA5E9', GREEN = '#10B981', AMBER = '#F59E0B', RED = '#EF4444', PINK = '#EC4899', GRAY = '#A1A1AA';
const PALE = { indigo: '#E0E7FF', sky: '#E0F2FE', green: '#D1FAE5', amber: '#FEF3C7', red: '#FEE2E2', pink: '#FCE7F3', gray: '#F4F4F5' };
const NOTE = { yellow: '#FDE68A', orange: '#FED7AA', pink: '#FBCFE8', violet: '#DDD6FE', blue: '#BFDBFE', green: '#BBF7D0' };
const WIRE = { stroke: GRAY, width: 1.5 } as const;

const template = (id: string, name: string, category: TemplateCategory, hint: string, draw: (s: Sketch) => void, background: Background = 'dots'): Template => ({
  id, name, category, hint, background,
  build: () => {
    const s = new Sketch();
    draw(s);
    return s.elements;
  },
});

function brainstorming(s: Sketch): void {
  s.title(0, 0, 'Brainstorm', 'One idea per note. Collect first, judge later.');
  s.box(380, 330, 300, 120, 'What problem are we solving?', { fill: INDIGO, stroke: INDIGO, size: 22, bold: true });
  const groups: [number, number, string, Color, string[]][] = [
    [0, 120, 'People', NOTE.yellow, ['Who is affected?', 'Who decides?']], [720, 120, 'Ideas', NOTE.green, ['Bold idea', 'Simple idea']],
    [0, 480, 'Constraints', NOTE.pink, ['Time', 'Budget']], [720, 480, 'Next steps', NOTE.blue, ['Try this week', 'Ask an expert']],
  ];
  for (const [x, y, label, color, notes] of groups) {
    s.text(x, y, label, { size: 20, bold: true });
    notes.forEach((n, i) => s.note(x + i * 160, y + 40, n, color));
  }
}

function mindMap(s: Sketch): void {
  const [cx, cy] = [600, 380];
  const branches: [number, number, string, Color, Color, string[]][] = [
    [900, 130, 'Goals', INDIGO, PALE.indigo, ['Short term', 'Long term']], [960, 380, 'People', SKY, PALE.sky, ['Team', 'Partners', 'Customers']],
    [900, 630, 'Resources', GREEN, PALE.green, ['Budget', 'Tools']], [300, 130, 'Risks', RED, PALE.red, ['Unknowns', 'Dependencies']],
    [240, 380, 'Ideas', AMBER, PALE.amber, ['Now', 'Next', 'Later']], [300, 630, 'Questions', PINK, PALE.pink, ['To research', 'To ask']],
  ];
  for (const [x, y, label, color, fill, leaves] of branches) {
    const right = x > cx;
    s.line(cx + (right ? 100 : -100), cy, x + (right ? -70 : 70), y, { color, width: 4, bend: y === cy ? 0 : right === y < cy ? -24 : 24 });
    leaves.forEach((leaf, i) => {
      const ly = y + (i - (leaves.length - 1) / 2) * 52;
      s.line(x + (right ? 70 : -70), y, x + (right ? 130 : -130), ly, { color });
      s.box(right ? x + 130 : x - 260, ly - 19, 130, 38, leaf, { stroke: color, size: 15 });
    });
    s.box(x - 70, y - 26, 140, 52, label, { stroke: color, fill, bold: true, size: 18 });
  }
  s.box(cx - 120, cy - 50, 240, 100, 'Central topic', { fill: INDIGO, stroke: INDIGO, bold: true, size: 24, shape: 'ellipse' });
}

function architecture(s: Sketch): void {
  s.title(0, 0, 'System architecture', 'Requests flow top to bottom. Rename the boxes to match your system.');
  const layer = (y: number, label: string, fill: Color, stroke: Color): void => {
    s.box(0, y, 1000, 130, '', { fill, stroke, width: 1 }).text(20, y + 14, label, { bold: true, color: '#52525B' });
  };
  layer(110, 'Clients', PALE.sky, SKY);
  layer(280, 'Edge', PALE.indigo, INDIGO);
  layer(450, 'Services', PALE.green, GREEN);
  layer(620, 'Data', PALE.amber, AMBER);
  const node = (x: number, y: number, text: string, stroke: Color): void => void s.box(x, y, 180, 60, text, { fill: '#FFFFFF', stroke });
  ['Web app', 'Mobile app', 'Partner API'].forEach((t, i) => node(180 + i * 270, 150, t, SKY));
  node(450, 320, 'API gateway', INDIGO);
  node(720, 320, 'Identity', INDIGO);
  ['Orders', 'Catalog', 'Notifications'].forEach((t, i) => node(180 + i * 270, 490, t, GREEN));
  ['PostgreSQL', 'Search index', 'Queue'].forEach((t, i) => node(180 + i * 270, 660, t, AMBER));
  for (const x of [270, 540, 810]) s.arrow(x, 212, 540 + (x - 540) * 0.2, 316, { color: '#52525B' });
  s.arrow(632, 350, 716, 350, { color: '#52525B', dash: 'dashed' });
  for (const x of [270, 540, 810]) s.arrow(540 + (x - 540) * 0.2, 382, x, 486, { color: '#52525B' }).arrow(x, 552, x, 656, { color: '#52525B' });
}

function database(s: Sketch): void {
  s.title(0, 0, 'Database design', 'PK marks a primary key, FK a foreign key.');
  const table = (x: number, y: number, name: string, color: Color, columns: string[]): void => {
    const h = columns.length * 27 + 24;
    s.box(x, y + 44, 260, h, columns.join('\n'), { shape: 'rectangle', fill: '#FFFFFF', stroke: color, font: 'mono', size: 14, align: 'left' });
    s.box(x, y, 260, 44, name, { shape: 'rectangle', fill: color, stroke: color, bold: true, size: 17 });
  };
  table(0, 120, 'users', INDIGO, ['PK id          uuid', '   email       text', '   name        text', '   created_at  timestamp']);
  table(400, 120, 'orders', SKY, ['PK id          uuid', 'FK user_id     uuid', '   status      text', '   total       numeric', '   created_at  timestamp']);
  table(800, 120, 'order_items', GREEN, ['PK id          uuid', 'FK order_id    uuid', 'FK product_id  uuid', '   quantity    integer']);
  table(400, 440, 'products', AMBER, ['PK id          uuid', '   name        text', '   price       numeric', '   stock       integer']);
  s.line(262, 200, 398, 230).line(662, 200, 798, 230).line(662, 520, 930, 300, { bend: 50 });
  s.text(272, 172, '1').text(372, 236, 'n').text(672, 172, '1').text(772, 236, 'n').text(672, 526, '1').text(940, 306, 'n');
}

function flowchart(s: Sketch): void {
  const x = 300;
  s.box(x, 0, 200, 64, 'Start', { shape: 'ellipse', fill: PALE.green, stroke: GREEN, bold: true });
  s.arrow(x + 100, 68, x + 100, 116);
  s.box(x, 120, 200, 76, 'Receive request', { shape: 'rectangle', fill: PALE.sky, stroke: SKY });
  s.arrow(x + 100, 200, x + 100, 246);
  s.box(x - 20, 250, 240, 150, 'Is it valid?', { shape: 'diamond', fill: PALE.amber, stroke: AMBER });
  s.arrow(x + 224, 325, x + 336, 325).text(x + 256, 296, 'No');
  s.box(x + 340, 287, 200, 76, 'Explain the problem', { shape: 'rectangle', fill: PALE.red, stroke: RED });
  s.arrow(x + 440, 283, x + 204, 158, { bend: 50 });
  s.arrow(x + 100, 404, x + 100, 466).text(x + 112, 418, 'Yes');
  s.box(x, 470, 200, 76, 'Process request', { shape: 'rectangle', fill: PALE.sky, stroke: SKY });
  s.arrow(x + 100, 550, x + 100, 596);
  s.box(x, 600, 200, 64, 'Done', { shape: 'ellipse', fill: PALE.green, stroke: GREEN, bold: true });
}

function businessModel(s: Sketch): void {
  s.title(0, 0, 'Business model canvas');
  const cell = (x: number, y: number, w: number, h: number, label: string, prompt: string, fill: Color, stroke: Color): void => {
    s.box(x, y, w, h, '', { shape: 'rectangle', fill, stroke, width: 1.5 });
    s.text(x + 16, y + 14, label, { bold: true, size: 17, color: '#18181B' }).text(x + 16, y + 42, prompt, { size: 14, color: '#52525B', w: w - 32 });
  };
  const [w, h] = [240, 210];
  cell(0, 70, w, h * 2, 'Key partners', 'Who helps us deliver?', PALE.indigo, INDIGO);
  cell(w, 70, w, h, 'Key activities', 'What must we do well?', PALE.sky, SKY);
  cell(w, 70 + h, w, h, 'Key resources', 'What do we rely on?', PALE.sky, SKY);
  cell(w * 2, 70, w, h * 2, 'Value proposition', 'Which problem do we solve, and for whom?', PALE.amber, AMBER);
  cell(w * 3, 70, w, h, 'Customer relationships', 'How do we keep customers?', PALE.pink, PINK);
  cell(w * 3, 70 + h, w, h, 'Channels', 'How do we reach them?', PALE.pink, PINK);
  cell(w * 4, 70, w, h * 2, 'Customer segments', 'Who are we creating value for?', PALE.green, GREEN);
  cell(0, 70 + h * 2, w * 2.5, 170, 'Cost structure', 'What are our largest costs?', PALE.red, RED);
  cell(w * 2.5, 70 + h * 2, w * 2.5, 170, 'Revenue streams', 'What do customers pay for?', PALE.green, GREEN);
}

function projectPlan(s: Sketch): void {
  s.title(0, 0, 'Project plan', 'Drag and stretch the bars to change the schedule.');
  const [left, top, col, row] = [220, 120, 120, 64];
  const tasks: [string, number, number, Color][] = [['Research', 0, 2, SKY], ['Design', 1, 2.5, INDIGO], ['Build', 3, 4, GREEN], ['Test', 5.5, 2, AMBER], ['Launch', 7, 1, PINK]];
  for (let i = 0; i < 8; i++) {
    s.text(left + i * col, top, `Week ${i + 1}`, { w: col, align: 'center', bold: true, size: 15 });
    s.line(left + i * col, top + 36, left + i * col, top + 48 + tasks.length * row, { color: '#D4D4D8', width: 1 });
  }
  tasks.forEach(([name, start, length, color], i) => {
    const y = top + 52 + i * row;
    s.text(0, y + 9, name, { size: 18 });
    s.box(left + start * col + 4, y, length * col - 8, 40, '', { fill: color, stroke: color });
  });
  const y = top + 80 + tasks.length * row;
  s.text(0, y + 18, 'Milestones', { size: 18, bold: true });
  ([[3, 'Design approved'], [7, 'Ready to launch']] as const).forEach(([week, label]) => {
    s.box(left + week * col - 12, y + 16, 24, 24, '', { shape: 'diamond', fill: RED, stroke: RED }).text(left + week * col + 22, y + 17, label);
  });
}

function kanban(s: Sketch): void {
  s.title(0, 0, 'Kanban board', 'Move notes to the right as work progresses.');
  const columns: [string, Color, Color, string[]][] = [
    ['Backlog', PALE.gray, NOTE.yellow, ['Gather needs', 'Compare options', 'Write brief']], ['To do', PALE.sky, NOTE.blue, ['Draft design', 'Plan tests']],
    ['In progress', PALE.amber, NOTE.orange, ['Build prototype']], ['Done', PALE.green, NOTE.green, ['Kickoff meeting']],
  ];
  columns.forEach(([name, fill, note, cards], i) => {
    const x = i * 260;
    s.box(x, 110, 240, 600, '', { fill, stroke: '#D4D4D8', width: 1 }).text(x + 20, 126, name, { bold: true, size: 18, color: '#18181B' });
    cards.forEach((card, j) => s.note(x + 40, 170 + j * 176, card, note, 160));
  });
}

function swot(s: Sketch): void {
  s.title(0, 0, 'SWOT analysis');
  const cells: [string, string, Color, Color, Color][] = [
    ['Strengths', 'What do we do better than others?', PALE.green, GREEN, NOTE.green], ['Weaknesses', 'Where do we fall short?', PALE.red, RED, NOTE.pink],
    ['Opportunities', 'What could we take advantage of?', PALE.sky, SKY, NOTE.blue], ['Threats', 'What could hold us back?', PALE.amber, AMBER, NOTE.yellow],
  ];
  cells.forEach(([name, prompt, fill, stroke, note], i) => {
    const [x, y] = [(i % 2) * 500, 70 + Math.floor(i / 2) * 340];
    s.box(x, y, 480, 320, '', { fill, stroke }).text(x + 24, y + 20, name, { size: 24, bold: true, color: '#18181B' }).text(x + 24, y + 56, prompt, { color: '#52525B' });
    s.note(x + 24, y + 110, 'Add a point', note, 150);
  });
}

function weekly(s: Sketch): void {
  s.title(0, 0, 'Weekly plan', 'Week of');
  ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'].forEach((day, i) => {
    const weekend = i > 4;
    s.box(i * 180, 110, 170, 48, day, { fill: weekend ? PALE.pink : PALE.indigo, stroke: weekend ? PINK : INDIGO, bold: true });
    s.box(i * 180, 168, 170, 360, '', { stroke: '#D4D4D8', width: 1.5 });
  });
  s.box(0, 550, 620, 200, '', { fill: PALE.amber, stroke: AMBER }).text(20, 566, 'Top three priorities', { bold: true, size: 18, color: '#18181B' }).text(20, 604, '1.\n2.\n3.', { size: 20, color: '#18181B' });
  s.box(630, 550, 620, 200, '', { stroke: '#D4D4D8' }).text(650, 566, 'Notes', { bold: true, size: 18 });
}

function meeting(s: Sketch): void {
  s.title(0, 0, 'Meeting notes', 'Date:            Attendees:');
  const section = (y: number, h: number, label: string, body: string, color: Color): void => {
    s.line(0, y, 0, y + h, { color, width: 4 }).text(20, y, label, { size: 20, bold: true }).text(20, y + 36, body, { size: 17, w: 560 });
  };
  section(120, 150, 'Agenda', '1. Review last actions\n2. Main topic\n3. Next steps', INDIGO);
  section(310, 210, 'Discussion', 'Write or sketch here.', SKY);
  section(560, 130, 'Decisions', 'What did we agree on?', GREEN);
  s.text(680, 120, 'Action items', { size: 20, bold: true });
  ['Who, what, by when', 'Who, what, by when', 'Who, what, by when', 'Who, what, by when'].forEach((t, i) => s.note(680 + (i % 2) * 190, 170 + Math.floor(i / 2) * 190, t, NOTE.yellow, 170));
}

function journey(s: Sketch): void {
  s.title(0, 0, 'User journey', 'Follow one person through one goal.');
  const stages = ['Discover', 'Compare', 'Sign up', 'First use', 'Return'];
  const rows: [string, Color, string][] = [['Actions', NOTE.blue, 'What do they do?'], ['Thoughts', NOTE.yellow, 'What are they thinking?']];
  stages.forEach((stage, i) => s.box(160 + i * 200, 110, 190, 56, stage, { fill: INDIGO, stroke: INDIGO, bold: true, size: 18, shape: 'rectangle' }));
  rows.forEach(([label, color, prompt], r) => {
    s.text(0, 240 + r * 180, label, { bold: true, size: 18 });
    stages.forEach((_, i) => s.note(180 + i * 200, 185 + r * 170, prompt, color, 150));
  });
  s.text(0, 610, 'Feelings', { bold: true, size: 18 });
  s.box(160, 530, 990, 180, '', { stroke: '#D4D4D8', width: 1.5 });
  const mood = [[0, 0.5], [0.2, 0.3], [0.45, 0.8], [0.7, 0.25], [1, 0.15]];
  const points = Array.from({ length: 81 }, (_, i): [number, number] => {
    const t = i / 80;
    const k = Math.max(0, mood.findLastIndex(([x]) => x <= t));
    const [a, b] = [mood[k], mood[Math.min(k + 1, mood.length - 1)]];
    const u = b[0] === a[0] ? 0 : (t - a[0]) / (b[0] - a[0]);
    return [180 + t * 950, 545 + (a[1] + (b[1] - a[1]) * (u * u * (3 - 2 * u))) * 150];
  });
  s.ink(points, PINK, 6);
}

function websiteWireframe(s: Sketch): void {
  s.frame(0, 0, 1200, 860, 'Home page');
  s.box(40, 24, 120, 36, 'Logo', { ...WIRE, bold: true });
  ['Product', 'Pricing', 'About'].forEach((t, i) => s.text(760 + i * 100, 31, t));
  s.box(1060, 24, 100, 36, 'Sign in', { fill: '#71717A', stroke: '#71717A' });
  s.line(0, 84, 1200, 84, { color: GRAY, width: 1.5 });
  s.text(60, 160, 'A clear headline that\nstates the benefit', { size: 40, bold: true }).text(60, 290, 'One supporting sentence that explains how it works.', { size: 18 });
  s.box(60, 344, 160, 48, 'Primary action', { fill: INDIGO, stroke: INDIGO });
  picture(s, 660, 130, 480, 290);
  for (let i = 0; i < 3; i++) {
    const x = 60 + i * 370;
    s.box(x, 490, 340, 260, '', WIRE);
    picture(s, x + 20, 510, 300, 120);
    s.text(x + 20, 648, 'Feature title', { bold: true, size: 18 }).text(x + 20, 680, 'A short description of the feature.', { w: 300, size: 15 });
  }
  s.line(0, 790, 1200, 790, { color: GRAY, width: 1.5 }).text(60, 812, 'Footer links');
}

/** Crossed box: the usual wireframe symbol for an image. */
function picture(s: Sketch, x: number, y: number, w: number, h: number): void {
  s.box(x, y, w, h, '', { ...WIRE, shape: 'rectangle' }).line(x, y, x + w, y + h, { color: GRAY, width: 1.5 }).line(x + w, y, x, y + h, { color: GRAY, width: 1.5 });
}

function mobileWireframe(s: Sketch): void {
  const [w, h] = [340, 700];
  const screen = (i: number, name: string): number => {
    const x = i * 420;
    s.frame(x, 0, w, h, name);
    return x;
  };
  let x = screen(0, 'Sign in');
  s.box(x + 130, 120, 80, 80, 'Logo', { ...WIRE, shape: 'ellipse' }).text(x + 40, 240, 'Welcome back', { size: 26, bold: true, w: 260, align: 'center' });
  s.box(x + 30, 310, 280, 50, 'Email', { ...WIRE, align: 'left' }).box(x + 30, 376, 280, 50, 'Password', { ...WIRE, align: 'left' }).box(x + 30, 450, 280, 52, 'Sign in', { fill: INDIGO, stroke: INDIGO, bold: true });
  x = screen(1, 'List');
  s.text(x + 24, 40, 'Items', { size: 26, bold: true }).box(x + 24, 88, 292, 42, 'Search', { ...WIRE, align: 'left' });
  for (let i = 0; i < 5; i++) {
    const y = 154 + i * 88;
    s.box(x + 24, y, 60, 60, '', WIRE).text(x + 100, y + 4, 'Item title', { bold: true }).text(x + 100, y + 30, 'Supporting text', { size: 14 });
  }
  tabs(s, x, w, h);
  x = screen(2, 'Detail');
  picture(s, x, 0, w, 260);
  s.text(x + 24, 284, 'Item title', { size: 26, bold: true }).text(x + 24, 330, 'A longer description that helps someone decide what to do next.', { w: 292 });
  s.box(x + 24, 540, 292, 52, 'Primary action', { fill: INDIGO, stroke: INDIGO, bold: true });
  tabs(s, x, w, h);
  s.arrow(w + 4, 476, 416, 320, { color: PINK, bend: 20 }).arrow(420 + w + 4, 190, 836, 190, { color: PINK });
}

function tabs(s: Sketch, x: number, w: number, h: number): void {
  s.line(x, h - 70, x + w, h - 70, { color: GRAY, width: 1.5 });
  for (let i = 0; i < 4; i++) s.box(x + 34 + i * 82, h - 50, 28, 28, '', { ...WIRE, shape: i === 0 ? 'rounded' : 'ellipse' });
}

function mathematics(s: Sketch): void {
  s.title(0, 0, 'Functions and geometry', 'Write over anything. Your working stays editable.');
  const [ox, oy, u] = [280, 400, 40];
  for (let i = -6; i <= 6; i++) {
    s.line(ox + i * u, oy - 6 * u, ox + i * u, oy + 3 * u, { color: '#E4E4E7', width: 1, locked: true });
    if (i >= -6 && i <= 3) s.line(ox - 6 * u, oy + i * u, ox + 6 * u, oy + i * u, { color: '#E4E4E7', width: 1, locked: true });
  }
  s.arrow(ox - 6.3 * u, oy, ox + 6.4 * u, oy).arrow(ox, oy + 3.3 * u, ox, oy - 6.4 * u).text(ox + 6.5 * u, oy - 12, 'x', { font: 'serif', size: 20 }).text(ox + 10, oy - 6.8 * u, 'y', { font: 'serif', size: 20 });
  s.ink(Array.from({ length: 61 }, (_, i): [number, number] => {
    const x = -4 + (i / 60) * 8;
    return [ox + x * u, oy - (x * x * 0.45 - 1.5) * u];
  }), INDIGO, 5);
  s.text(ox + 3.6 * u, oy - 6.4 * u, 'y = ax² + bx + c', { font: 'serif', size: 22, color: INDIGO });
  s.line(700, 420, 980, 420, { width: 3 }).line(980, 420, 980, 210, { width: 3 }).line(980, 210, 700, 420, { width: 3, color: PINK }).box(956, 396, 24, 24, '', { shape: 'rectangle' });
  s.text(830, 430, 'a', { font: 'serif', size: 22 }).text(994, 300, 'b', { font: 'serif', size: 22 }).text(812, 276, 'c', { font: 'serif', size: 22, color: PINK });
  s.text(700, 480, 'a² + b² = c²', { font: 'serif', size: 30 });
  s.box(700, 550, 380, 130, 'Try it\nIf a = 3 and b = 4, what is c?', { fill: PALE.amber, stroke: AMBER, size: 18 });
}

function slides(s: Sketch): void {
  const [w, h] = [960, 540];
  const at = (i: number): [number, number] => [(i % 2) * (w + 80), Math.floor(i / 2) * (h + 90)];
  let [x, y] = at(0);
  s.frame(x, y, w, h, '1. Title').box(x, y, 24, h, '', { shape: 'rectangle', fill: INDIGO, stroke: INDIGO });
  s.text(x + 90, y + 180, 'Presentation title', { size: 60, bold: true }).text(x + 90, y + 280, 'Your name, date', { size: 24, color: '#71717A' });
  [x, y] = at(1);
  s.frame(x, y, w, h, '2. Problem').text(x + 60, y + 50, 'The problem', { size: 40, bold: true });
  s.text(x + 60, y + 150, 'State the situation in one sentence.\n\nExplain why it matters now.\n\nShow who it affects.', { size: 26, w: 480 });
  picture(s, x + 590, y + 130, 310, 320);
  [x, y] = at(2);
  s.frame(x, y, w, h, '3. Approach').text(x + 60, y + 50, 'Our approach', { size: 40, bold: true });
  ['Understand', 'Design', 'Deliver'].forEach((t, i) => {
    s.box(x + 60 + i * 300, y + 190, 240, 140, t, { size: 24, bold: true, fill: [PALE.sky, PALE.indigo, PALE.green][i], stroke: [SKY, INDIGO, GREEN][i] });
    if (i < 2) s.arrow(x + 306 + i * 300, y + 260, x + 354 + i * 300, y + 260, { width: 3 });
  });
  [x, y] = at(3);
  s.frame(x, y, w, h, '4. Next steps').text(x + 60, y + 50, 'Next steps', { size: 40, bold: true });
  ['Agree on scope', 'Name an owner', 'Set the first date'].forEach((t, i) => {
    s.box(x + 60, y + 150 + i * 110, 64, 64, String(i + 1), { shape: 'ellipse', fill: INDIGO, stroke: INDIGO, bold: true, size: 24 }).text(x + 150, y + 163 + i * 110, t, { size: 28 });
  });
}

function notebook(s: Sketch): void {
  for (let page = 0; page < 2; page++) {
    const x = page * 860;
    s.frame(x, 0, 794, 1123, `Page ${page + 1}`);
    for (let y = 160; y <= 1080; y += 40) s.line(x, y, x + 794, y, { color: '#BFDBFE', width: 1, locked: true });
    s.line(x + 90, 0, x + 90, 1123, { color: '#FCA5A5', width: 1.5, locked: true });
    s.text(x + 110, 60, page === 0 ? 'Subject' : 'Continued', { font: 'hand', size: 44 });
  }
}

export const TEMPLATES: readonly Template[] = [
  template('blank', 'Blank whiteboard', 'Think', 'An empty infinite canvas', () => {}),
  template('notebook', 'Handwritten notebook', 'Teach and present', 'Ruled pages with a margin', notebook, 'blank'),
  template('brainstorming', 'Brainstorming', 'Think', 'Notes grouped around one question', brainstorming),
  template('mind-map', 'Mind map', 'Think', 'Branches from a central topic', mindMap),
  template('user-journey', 'User journey', 'Think', 'Stages, thoughts and feelings', journey),
  template('swot', 'SWOT analysis', 'Think', 'Strengths, weaknesses, opportunities, threats', swot),
  template('project-plan', 'Project planning', 'Plan', 'Eight-week timeline with milestones', projectPlan),
  template('kanban', 'Kanban', 'Plan', 'Four columns from backlog to done', kanban),
  template('weekly', 'Weekly planning', 'Plan', 'Seven days and three priorities', weekly),
  template('meeting', 'Meeting notes', 'Plan', 'Agenda, decisions and actions', meeting),
  template('business-model', 'Business model canvas', 'Plan', 'Nine building blocks on one page', businessModel),
  template('architecture', 'Software architecture', 'Build', 'Layered services and data stores', architecture),
  template('database', 'Database design', 'Build', 'Tables with keys and relations', database),
  template('flowchart', 'Flowchart', 'Build', 'Steps with a decision', flowchart),
  template('website', 'Website wireframe', 'Build', 'Desktop landing page', websiteWireframe),
  template('mobile', 'Mobile app wireframes', 'Build', 'Three connected screens', mobileWireframe),
  template('mathematics', 'Education and mathematics', 'Teach and present', 'Graph axes, triangle and exercise', mathematics),
  template('slides', 'Presentation slides', 'Teach and present', 'Four 16:9 frames', slides, 'blank'),
];
