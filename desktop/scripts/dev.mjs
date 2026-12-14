/**
 * Entorno de desarrollo: compila el proceso principal en modo vigilancia, levanta Vite
 * para la interfaz y abre Electron apuntando al servidor de desarrollo.
 * Los cambios en la interfaz se ven al instante; los del proceso principal requieren
 * cerrar y volver a ejecutar `npm run dev`.
 */
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { createServer } from 'vite';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);

function ejecutar(comando, argumentos, opciones = {}) {
  return new Promise((resolve, reject) => {
    const hijo = spawn(comando, argumentos, { cwd: raiz, stdio: 'inherit', ...opciones });
    hijo.on('exit', (codigo) => (codigo === 0 ? resolve() : reject(new Error(`${comando} terminó con código ${codigo}`))));
  });
}

await ejecutar(process.execPath, ['scripts/build-main.mjs']);
const vigilancia = spawn(process.execPath, ['scripts/build-main.mjs', '--watch'], { cwd: raiz, stdio: 'inherit' });

const servidor = await createServer({ configFile: join(raiz, 'vite.config.mts') });
await servidor.listen();
const url = servidor.resolvedUrls?.local[0] ?? 'http://localhost:5173/';

const electron = spawn(require('electron'), ['.'], {
  cwd: raiz,
  stdio: 'inherit',
  env: { ...process.env, KIOSQUITO_URL_DEV: url },
});

electron.on('exit', async (codigo) => {
  vigilancia.kill();
  await servidor.close();
  process.exit(codigo ?? 0);
});
