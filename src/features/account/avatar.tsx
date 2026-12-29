const COLORS = ['#4F46E5', '#7C3AED', '#0369A1', '#047857', '#B45309', '#BE185D'];

/** Initials on a color that stays the same for each person. */
export function Avatar({ id, name }: { id: string; name: string }) {
  const color = COLORS[[...id].reduce((sum, c) => sum + c.charCodeAt(0), 0) % COLORS.length];
  const words = name.trim().split(/\s+/);
  const initials = [words[0], words.length > 1 ? words.at(-1)! : ''].map((w) => Array.from(w)[0] ?? '').join('').toLocaleUpperCase();
  return <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-full text-xs font-semibold text-white" style={{ background: color }}>{initials}</span>;
}
