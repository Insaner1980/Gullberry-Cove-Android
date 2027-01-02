import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'

/** The phone keeps finished seasons, see `kept.ts`. They are painted anew when anything that they are made of changes. */
const paintings = createHash('sha256')
for (const file of ['src/island/dye.ts', 'src/island/gl.ts', 'public/art/now-hd.webp', 'public/art/dye.webp', 'public/art/pinewood/summer.webp', 'public/art/pinewood/dye.webp']) {
  paintings.update(readFileSync(new URL(file, import.meta.url)))
}

export default defineConfig({
  base: './',
  define: { 'import.meta.env.PAINTINGS_VERSION': JSON.stringify(paintings.digest('hex').slice(0, 16)) },
  resolve: { alias: { '#platform': fileURLToPath(new URL('./src/platform/android.ts', import.meta.url)) } },
  worker: { format: 'es' },
  build: {
    outDir: 'dist/android', emptyOutDir: true, target: 'es2023',
    assetsInlineLimit: 0, modulePreload: { polyfill: false },
  },
})
