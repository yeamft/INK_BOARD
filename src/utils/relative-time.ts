const UNITS: readonly [Intl.RelativeTimeFormatUnit, number][] = [['week', 604_800], ['day', 86_400], ['hour', 3600], ['minute', 60]];
const relative = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });

export function formatRelative(time: number, now = Date.now()): string {
  const seconds = (now - time) / 1000;
  if (seconds < 60) return 'just now';
  if (seconds > 30 * 86_400) return `on ${new Date(time).toLocaleDateString('en', { day: 'numeric', month: 'short', year: 'numeric' })}`;
  const [unit, size] = UNITS.find(([, s]) => seconds >= s)!;
  return relative.format(-Math.floor(seconds / size), unit);
}
