// Build da prévia no navegador: a mesma interface, com dados guardados no localStorage.
// Serve só para validar telas e fluxo. O app de verdade é o Electron.
import { resolve } from 'node:path'
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import tailwindcss from '@tailwindcss/vite'
import { viteSingleFile } from 'vite-plugin-singlefile'

export default defineConfig({
  root: resolve(__dirname, 'src/renderer'),
  base: './',
  resolve: {
    alias: {
      '@shared': resolve(__dirname, 'src/shared'),
      '@': resolve(__dirname, 'src/renderer/src')
    }
  },
  define: { __WEB_PREVIEW__: 'true' },
  plugins: [
    vue(),
    tailwindcss(),
    viteSingleFile(),
    {
      // o arquivo único embute os scripts; a CSP do Electron bloquearia isso
      name: 'remove-csp',
      transformIndexHtml: (html) =>
        html.replace(/<meta\s+http-equiv="Content-Security-Policy"[\s\S]*?\/>/, '')
    }
  ],
  build: { outDir: resolve(__dirname, 'out/web'), emptyOutDir: true }
})
