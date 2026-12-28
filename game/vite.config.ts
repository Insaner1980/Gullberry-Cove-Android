import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'

export default defineConfig({
  base: './',
  resolve: { alias: { '#platform': fileURLToPath(new URL('./src/platform/android.ts', import.meta.url)) } },
  worker: { format: 'es' },
  build: {
    outDir: 'dist/android', emptyOutDir: true, target: 'es2023',
    assetsInlineLimit: 0, modulePreload: { polyfill: false },
  },
})
