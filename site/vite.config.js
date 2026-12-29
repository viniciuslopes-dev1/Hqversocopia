import { defineConfig } from 'vite';

// Landing page. Sai em dist/conheca, ao lado do app. Ainda não entra no build
// publicado: só com `npm run build:site`, depois do app, para ficar fora do cache do PWA.
export default defineConfig({
  root: import.meta.dirname,
  base: './',
  build: { outDir: process.env.SAIDA || '../dist/conheca', emptyOutDir: true, target: 'es2022', chunkSizeWarningLimit: 800, assetsInlineLimit: 0 },
});
