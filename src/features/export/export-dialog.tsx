import { Crop } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Segmented } from '@/components/ui/segmented';
import { Select } from '@/components/ui/select';
import { withContents } from '@/engine/commands/frames';
import { elementBounds } from '@/engine/geometry/element-geometry';
import type { ThemeName } from '@/engine/renderer/theme';
import { exportArea, planRaster, renderToCanvas } from '@/engine/serialization/export-raster';
import { useSession } from '@/features/editor/session-context';
import { useEditor } from '@/stores/editor-store';
import { toast } from '@/stores/toast-store';
import type { FrameElement } from '@/types/document';
import { downloadBlob } from '@/utils/download';
import { exportBoard, FORMATS, isDocument, type ExportFormat, type ExportItem } from './export-board';

const LABELS: Record<ExportFormat, string> = { png: 'PNG', jpeg: 'JPEG', svg: 'SVG', pdf: 'PDF', inkflow: 'InkFlow', json: 'JSON' };
const HINTS: Partial<Record<ExportFormat, string>> = {
  svg: 'Vector file. Text uses the fonts installed where it is opened.',
  inkflow: 'The complete board with its images, compressed. Open it from the main menu.',
  json: 'The complete board with its images as readable JSON.',
};
const PREVIEW_SIDE = 400;

type Scope = 'board' | 'selection' | 'region' | 'frames' | `frame:${string}`;

export function ExportDialog({ onClose }: { onClose(): void }) {
  const session = useSession();
  const { engine } = session;
  const selected = useEditor((s) => s.selected);
  const region = useEditor((s) => s.exportRegion);
  const visible = engine.scene.visible();
  const frames = useMemo(() => engine.scene.frames(), [engine, visible]);
  const [scope, setScope] = useState<Scope>(region ? 'region' : selected.length === 1 && selected[0].type === 'frame' ? `frame:${selected[0].id}` : selected.length > 0 ? 'selection' : 'board');
  const [format, setFormat] = useState<ExportFormat>('png');
  const [scale, setScale] = useState<'1' | '2' | '4'>('2');
  const [paper, setPaper] = useState<ThemeName | 'transparent'>(engine.themeName);
  const [preview, setPreview] = useState<string | null>(null);
  const [working, setWorking] = useState(false);

  const items = useMemo<ExportItem[]>(() => {
    const frameItem = (f: FrameElement): ExportItem => ({ name: f.name, content: { elements: visible, area: elementBounds(f) } });
    if (scope === 'selection') return [{ name: '', content: { elements: withContents(engine.scene, selected).filter((el) => !el.hidden) } }];
    if (scope === 'region' && region) return [{ name: '', content: { elements: visible, area: region } }];
    if (scope === 'frames') return frames.map(frameItem);
    const frame = frames.find((f) => scope === `frame:${f.id}`);
    return frame ? [frameItem(frame)] : [{ name: '', content: { elements: visible } }];
  }, [scope, region, selected, visible, frames, engine]);

  const document = isDocument(format);
  // JPEG and PDF pages are always opaque.
  const canBeTransparent = format === 'png' || format === 'svg';
  const background = paper === 'transparent' && !canBeTransparent ? engine.themeName : paper;
  const look = useMemo(() => ({ transparent: background === 'transparent', theme: background === 'transparent' ? engine.themeName : background }), [background, engine]);
  const first = document ? { elements: visible } : items[0]?.content;
  const plan = useMemo(() => (first ? planRaster(first, Number(scale)) : null), [first, scale]);

  useEffect(() => {
    let active = true;
    const area = first && exportArea(first);
    if (!first || !area) return;
    void engine.assets.ensure(first.elements.flatMap((el) => (el.type === 'image' ? [el.assetId] : []))).then(() => {
      if (!active) return;
      const fit = Math.min(1, PREVIEW_SIDE / (area.maxX - area.minX), PREVIEW_SIDE / (area.maxY - area.minY));
      setPreview(renderToCanvas(first, { ...look, scale: fit * 1.5, image: (id) => engine.assets.get(id) }).toDataURL());
    });
    return () => {
      active = false;
    };
  }, [first, look, engine]);

  const save = async (): Promise<void> => {
    setWorking(true);
    try {
      for (const file of await exportBoard(session, { format, items, look, scale: Number(scale) })) downloadBlob(file.blob, file.filename);
      onClose();
    } catch (error) {
      console.error(error);
      toast(error instanceof Error ? error.message : 'The export failed.', { tone: 'danger' });
    } finally {
      setWorking(false);
    }
  };

  const pickRegion = (): void => {
    onClose();
    engine.setTool('region');
    toast('Drag over the area you want to export. Press Esc to cancel.');
  };

  const scopes: { value: Scope; label: string }[] = [
    { value: 'board', label: 'Entire board' },
    ...(selected.length > 0 ? [{ value: 'selection' as const, label: 'Selection' }] : []),
    ...(region ? [{ value: 'region' as const, label: 'Chosen area' }] : []),
    ...(frames.length > 1 ? [{ value: 'frames' as const, label: format === 'pdf' ? 'All frames, one page each' : 'All frames, one file each' }] : []),
    ...frames.map((f) => ({ value: `frame:${f.id}` as const, label: f.name })),
  ];

  return (
    <Dialog open onClose={onClose} title="Export" description="Save an image, a PDF, or a file you can open again later.">
      <div className="space-y-3 px-5 pb-5">
        <div className="flex h-48 items-center justify-center overflow-hidden rounded-xl border border-line bg-[repeating-conic-gradient(var(--hover)_0_25%,transparent_0_50%)] bg-[length:16px_16px]">
          {preview && <img src={preview} alt="Export preview" className="max-h-full max-w-full object-contain" />}
        </div>
        <Segmented label="Format" value={format} onChange={setFormat} options={FORMATS.map((f) => ({ value: f, label: LABELS[f], content: LABELS[f] }))} />
        {!document && (
          <>
            <Row label="Content">
              <div className="flex min-w-0 items-center gap-1">
                <Select label="Content" value={scope} options={scopes} onChange={setScope} />
                <Button size="sm" aria-label="Choose an area" title="Choose an area on the board" onClick={pickRegion}><Crop size={16} /></Button>
              </div>
            </Row>
            <Row label="Background">
              <Segmented label="Background" value={background} onChange={setPaper} options={[
                { value: 'light', label: 'Light', content: 'Light' }, { value: 'dark', label: 'Dark', content: 'Dark' },
                ...(canBeTransparent ? [{ value: 'transparent' as const, label: 'Transparent', content: 'Transparent' }] : []),
              ]} />
            </Row>
            {format !== 'svg' && (
              <Row label="Resolution">
                <Segmented label="Resolution" value={scale} onChange={setScale} options={(['1', '2', '4'] as const).map((s) => ({ value: s, label: `${s}x`, content: `${s}×` }))} />
              </Row>
            )}
          </>
        )}
        <p className="min-h-4 text-xs text-muted tabular-nums">
          {HINTS[format] ?? (plan && `${plan.width.toLocaleString()} × ${plan.height.toLocaleString()} px${plan.scale < Number(scale) - 1e-6 ? '. Reduced to the largest image browsers can create.' : ''}`)}
        </p>
        <Button variant="primary" size="md" className="w-full" disabled={working || !first} onClick={() => void save()}>{working ? 'Exporting…' : `Download ${LABELS[format]}`}</Button>
      </div>
    </Dialog>
  );
}

const Row = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div className="flex items-center justify-between gap-3"><span className="text-muted">{label}</span>{children}</div>
);
