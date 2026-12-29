import type { Engine } from '@/engine/engine';

/**
 * `onCloseAutoFocus` handler that hands the keyboard back to the canvas, unless
 * another menu or dialog has opened meanwhile: taking its focus would close it.
 */
export const returnFocus = (engine: Engine) => (e: Event): void => {
  e.preventDefault();
  if (!document.querySelector('[role="dialog"][data-state="open"], [role="menu"][data-state="open"]')) engine.focus();
};
