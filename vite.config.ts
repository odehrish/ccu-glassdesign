import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { viteSingleFile } from 'vite-plugin-singlefile'
import { readFileSync } from 'node:fs'

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'))

const ccu = process.env.CCU ?? 'http://127.0.0.1'

export default defineConfig(({ mode }) => ({
  base: './',
  plugins: [react(), ...(mode === 'demo' ? [viteSingleFile()] : [])],
  define: { __DEMO__: JSON.stringify(mode === 'demo'), __APP_VERSION__: JSON.stringify(pkg.version) },
  build: {
    outDir: mode === 'demo' ? 'dist-demo' : 'dist',
    target: 'es2020',
    assetsInlineLimit: mode === 'demo' ? 100_000_000 : 4096,
    chunkSizeWarningLimit: 2000,
  },
  server: {
    host: true,
    proxy: { '/api': ccu, '/config/img': ccu },
  },
}))
