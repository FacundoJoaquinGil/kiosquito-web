import { fileURLToPath } from 'node:url';

import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

import { POLITICA_CONTENIDO } from './src/main/platform/seguridad.ts';

/**
 * Inyecta la política de contenido solo en la compilación final.
 * En desarrollo, el servidor de Vite necesita scripts en línea para recargar en caliente.
 */
function politicaDeContenido(): Plugin {
  return {
    name: 'kiosquito-politica-contenido',
    apply: 'build',
    transformIndexHtml: () => [
      { tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: POLITICA_CONTENIDO }, injectTo: 'head-prepend' },
    ],
  };
}

export default defineConfig({
  root: 'src/renderer',
  // Los archivos .env (solo .env.demo) están en la carpeta del proyecto, no en src/renderer.
  envDir: fileURLToPath(new URL('.', import.meta.url)),
  base: './',
  plugins: [react(), politicaDeContenido()],
  server: { port: 5173, strictPort: true },
  build: {
    outDir: '../../dist/renderer',
    emptyOutDir: true,
    // Piso común: Chromium 108 de Electron 22 (instalador clásico).
    target: 'chrome108',
    cssTarget: 'chrome108',
    modulePreload: { polyfill: false },
    reportCompressedSize: false,
    sourcemap: false,
  },
});
