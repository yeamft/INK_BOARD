import { fileURLToPath, URL } from 'node:url';
import { defineConfig } from 'vite';

/** Bundles the server; dependencies stay in node_modules. */
export default defineConfig({
  publicDir: false,
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  build: { ssr: 'server/main.ts', outDir: 'dist-server', target: 'node24', emptyOutDir: true },
});
