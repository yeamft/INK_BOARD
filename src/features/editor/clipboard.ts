import { useEffect } from 'react';
import { newElement } from '@/engine/commands/new-element';
import type { Engine } from '@/engine/engine';
import { visualBounds } from '@/engine/geometry/element-geometry';
import type { Vec } from '@/engine/geometry/vec';
import { isTextTarget } from '@/engine/input/input-controller';
import { parseElements, serializeElements } from '@/engine/serialization/schema';
import { fitText } from '@/engine/text/layout';
import { importFiles } from '@/features/import/import-files';
import type { TextElement } from '@/types/document';
import type { EditorSession } from './session';

/** Used when the browser denies access to the system clipboard. */
let fallback = '';

/** Pastes InkFlow elements, or any other text as a text element, centred on `at`. */
export function pasteText(engine: Engine, text: string, at: Vec): void {
  const elements = parseElements(text);
  if (elements) {
    const b = visualBounds(elements);
    if (b) engine.insert(elements, at.x - (b.minX + b.maxX) / 2, at.y - (b.minY + b.maxY) / 2, 'Paste');
    return;
  }
  const content = text.replace(/\r\n?/g, '\n').trimEnd();
  if (!content.trim()) return;
  const long = content.split('\n').some((line) => line.length > 60);
  const el: TextElement = fitText({
    ...newElement(0), type: 'text', x: 0, y: 0, w: 480, h: 0,
    text: content, autoWidth: !long, ...engine.styles.text,
  });
  engine.insert([el], at.x - el.x - el.w / 2, at.y - el.y - el.h / 2, 'Paste');
}

export async function copySelection(engine: Engine, cut = false): Promise<void> {
  fallback = serializeElements(engine.selectedWithContents());
  if (cut) engine.deleteSelection();
  await navigator.clipboard?.writeText(fallback).catch(() => {});
}

export async function pasteFromMenu(engine: Engine, at: Vec): Promise<void> {
  const text = await navigator.clipboard?.readText().catch(() => fallback);
  pasteText(engine, text || fallback, at);
}

/** Native clipboard events need no permission prompt, unlike the async API. */
export function useClipboard(session: EditorSession): void {
  useEffect(() => {
    const { engine } = session;
    let pointer: Vec | null = null;
    let middleClickAt = -Infinity;
    const ignore = (e: ClipboardEvent): boolean => isTextTarget(e.target) || document.querySelector('[role="dialog"]') !== null;

    const onCopy = (e: ClipboardEvent): void => {
      if (ignore(e) || engine.selection.size === 0) return;
      e.preventDefault();
      fallback = serializeElements(engine.selectedWithContents());
      e.clipboardData?.setData('text/plain', fallback);
      if (e.type === 'cut') engine.deleteSelection();
    };
    const onPaste = (e: ClipboardEvent): void => {
      // On Linux a middle click pastes the primary selection; here it means "pan".
      if (ignore(e) || performance.now() - middleClickAt < 500) return;
      e.preventDefault();
      const at = pointer ? engine.camera.toWorld(pointer) : engine.camera.center();
      const text = e.clipboardData?.getData('text/plain');
      const files = [...(e.clipboardData?.files ?? [])];
      // Office apps offer text and a picture of it; the text is more useful.
      if (files.length > 0 && !text) void importFiles(session, files, at);
      else if (text) pasteText(engine, text, at);
    };
    const onMove = (e: PointerEvent): void => {
      const overCanvas = e.target instanceof Element && e.target.closest('.canvas-host');
      pointer = overCanvas ? { x: e.clientX, y: e.clientY } : null;
    };
    const onUp = (e: PointerEvent): void => {
      if (e.button === 1) middleClickAt = performance.now();
    };
    document.addEventListener('copy', onCopy);
    document.addEventListener('cut', onCopy);
    document.addEventListener('paste', onPaste);
    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerup', onUp);
    return () => {
      document.removeEventListener('copy', onCopy);
      document.removeEventListener('cut', onCopy);
      document.removeEventListener('paste', onPaste);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [session]);
}
