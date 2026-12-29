import { Segmented } from '@/components/ui/segmented';
import type { Dash, Head } from '@/types/document';

const WIDTHS = [1, 2, 4, 8] as const;

export function WidthField({ value, onChange }: { value: number | null; onChange(width: number): void }) {
  return (
    <Segmented label="Line width" value={value === null ? null : String(value)} onChange={(v) => onChange(Number(v))}
      options={WIDTHS.map((w) => ({
        value: String(w), label: `${w} px`, content: <span className="w-5 rounded-full bg-current" style={{ height: Math.min(w, 6) }} />,
      }))} />
  );
}

export function DashField({ value, onChange }: { value: Dash | null; onChange(dash: Dash): void }) {
  const line = (dash?: string) => <svg width="24" height="4" aria-hidden><path d="M2 2h20" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeDasharray={dash} /></svg>;
  return (
    <Segmented label="Line style" value={value} onChange={onChange}
      options={[
        { value: 'solid', label: 'Solid', content: line() },
        { value: 'dashed', label: 'Dashed', content: line('4 5') },
        { value: 'dotted', label: 'Dotted', content: line('0.1 5') },
      ]} />
  );
}

const HEAD_LABELS: Record<Head, string> = { none: 'None', arrow: 'Arrow', triangle: 'Triangle', dot: 'Dot' };

export function HeadField({ label, end, value, onChange }: { label: string; end: 'start' | 'end'; value: Head | null; onChange(head: Head): void }) {
  const tips: Record<Head, React.ReactNode> = {
    none: null,
    arrow: <path d="M16 3l5 5-5 5" fill="none" />,
    triangle: <path d="M15 4l6 4-6 4Z" fill="currentColor" />,
    dot: <circle cx="19" cy="8" r="2.5" fill="currentColor" />,
  };
  return (
    <div className="space-y-1.5">
      <span className="text-xs text-muted">{label}</span>
      <Segmented label={label} value={value} onChange={onChange}
        options={(Object.keys(tips) as Head[]).map((head) => ({
          value: head, label: HEAD_LABELS[head],
          content: (
            <svg width="24" height="16" viewBox="0 0 24 16" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={end === 'start' ? '-scale-x-100' : ''} aria-hidden>
              <path d="M3 8h17" />{tips[head]}
            </svg>
          ),
        }))} />
    </div>
  );
}
