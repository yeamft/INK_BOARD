export const isMac = /Mac|iPhone|iPad/.test(navigator.platform);

const SYMBOLS: Record<string, string> = isMac
  ? { mod: '⌘', shift: '⇧', alt: '⌥' }
  : { mod: 'Ctrl', shift: 'Shift', alt: 'Alt' };
const NAMES: Record<string, string> = { delete: 'Del', escape: 'Esc', tab: 'Tab' };

/** `mod+shift+z` → `Ctrl+Shift+Z` or `⌘⇧Z`. */
export const formatShortcut = (combo: string): string =>
  combo.split('+').map((k) => SYMBOLS[k] ?? NAMES[k] ?? k.toUpperCase()).join(isMac ? '' : '+');
