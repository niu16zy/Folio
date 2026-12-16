import { defineConfig } from 'vite'
export default defineConfig({
  base: './',
  build: { outDir: 'bundle', target: 'es2022' },
})
