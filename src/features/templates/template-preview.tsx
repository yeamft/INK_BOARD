import { useEffect, useRef } from 'react';
import { renderThumbnail } from '@/services/thumbnails';
import { useTheme } from '@/services/theme';
import type { Template } from './catalog';

/** Draws the template's real elements, so previews can never go out of date. */
export function TemplatePreview({ template }: { template: Template }) {
  const host = useRef<HTMLDivElement>(null);
  const theme = useTheme();
  useEffect(() => {
    let active = true;
    // Text is measured while building, so the fonts have to be there first.
    void Promise.all([document.fonts.load("400 16px 'Inter Variable'"), document.fonts.load("400 16px 'Caveat Variable'")]).then(() => {
      if (!active || !host.current) return;
      const canvas = renderThumbnail(template.build(), theme, 480);
      canvas.className = 'size-full object-cover';
      canvas.setAttribute('aria-hidden', 'true');
      host.current.replaceChildren(canvas);
    });
    return () => {
      active = false;
    };
  }, [template, theme]);
  return <div ref={host} className="aspect-[8/5] w-full" />;
}
