import { fileURLToPath, URL } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  // Only a worker imports it, so Vite would find it late and reload the page in the middle of writing.
  optimizeDeps: { include: ['@huggingface/transformers'] },
  worker: { format: 'es' },
  // pdf.js stays out of the shared chunk: it loads with the first PDF.
  build: { rolldownOptions: { output: { codeSplitting: { groups: [{ name: 'vendor', test: /node_modules\/(?!pdfjs-dist)/ }] } } } },
  test: {
    projects: [
      { extends: true, test: { name: 'client', environment: 'jsdom', include: ['src/**/*.test.{ts,tsx}'], setupFiles: ['src/tests/setup.ts'] } },
      { extends: true, test: { name: 'server', environment: 'node', include: ['server/**/*.test.ts'], globalSetup: ['server/tests/global-setup.ts'] } },
    ],
  },
});
