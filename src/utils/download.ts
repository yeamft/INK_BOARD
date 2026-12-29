export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export const safeFilename = (name: string): string => name.replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'board';
