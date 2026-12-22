import { defineConfig } from 'vite'

export default defineConfig({
  base: './',
  build: { target: 'safari17', assetsInlineLimit: 0, chunkSizeWarningLimit: 900 },
})
