import { useLayoutEffect, useRef } from 'react';
import { boxCenter } from '@/engine/geometry/bounds';
import { shapeTextColor } from '@/engine/renderer/draw-element';
import { contrastInk, resolveColor, THEMES } from '@/engine/renderer/theme';
import { cssFont, placedText, type TextBearing } from '@/engine/text/layout';
import { useEngine } from '@/features/editor/session-context';
import { useEditor } from '@/stores/editor-store';

/** Transparent textarea laid exactly over the text the canvas would draw. */
export function TextEditor() {
  const id = useEditor((s) => s.editingId);
  const el = useEditor((s) => s.selected.find((e) => e.id === s.editingId));
  return id && el && 'text' in el ? <Editor key={id} el={el} /> : null;
}

function Editor({ el }: { el: TextBearing }) {
  const engine = useEngine();
  const frame = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const placed = placedText(el);
  const theme = THEMES[engine.themeName];
  const color = el.type === 'sticky' ? contrastInk(resolveColor(el.color, theme)) : el.type === 'shape' ? shapeTextColor(el, theme) : resolveColor(el.textColor, theme);
  const decoration = 'underline' in el ? [el.underline && 'underline', el.strike && 'line-through'].filter(Boolean).join(' ') : '';
  const auto = el.type === 'text' && el.autoWidth;

  useLayoutEffect(() => {
    const place = (): void => {
      if (!frame.current) return;
      const c = engine.camera.toScreen(boxCenter(el));
      frame.current.style.transform = `translate(${c.x}px, ${c.y}px) rotate(${el.rotation}rad) scale(${engine.camera.zoom}) translate(${-el.w / 2}px, ${-el.h / 2}px)`;
    };
    place();
    return engine.events.on('camera', place);
  }, [engine, el]);

  useLayoutEffect(() => {
    const node = input.current!;
    node.focus({ preventScroll: true });
    node.select();
    const onWheel = (e: WheelEvent): void => {
      // Keep navigation working while the pointer rests on the text.
      e.preventDefault();
      e.stopPropagation();
      document.querySelector('.canvas-host')?.dispatchEvent(new WheelEvent('wheel', e));
    };
    node.addEventListener('wheel', onWheel, { passive: false });
    return () => node.removeEventListener('wheel', onWheel);
  }, []);

  return (
    <div ref={frame} className="absolute top-0 left-0 origin-top-left" style={{ width: el.w, height: el.h }}>
      <textarea
        ref={input}
        aria-label="Edit text"
        value={el.text}
        spellCheck
        onChange={(e) => engine.setText(e.target.value)}
        onBlur={() => engine.stopEditing()}
        onKeyDown={(e) => {
          if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))) {
            e.preventDefault();
            e.stopPropagation();
            engine.stopEditing();
            engine.focus();
          }
        }}
        className="absolute m-0 block resize-none overflow-hidden border-0 bg-transparent p-0 outline-none"
        style={{
          left: placed.box.x, top: placed.box.y, width: placed.box.w + (auto ? 2 : 0), height: placed.height + 2,
          font: cssFont(placed.spec), lineHeight: `${placed.lineHeight}px`, color, caretColor: theme.accent, textAlign: el.align,
          textDecoration: decoration || undefined, whiteSpace: auto ? 'pre' : 'pre-wrap', overflowWrap: 'anywhere', opacity: el.opacity,
        }}
      />
    </div>
  );
}
