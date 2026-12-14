/**
 * Ejecuta Vitest con el Node que trae Electron (ELECTRON_RUN_AS_NODE).
 * Así las pruebas usan exactamente el mismo binario de better-sqlite3 que la aplicación,
 * sin tener que compilarlo dos veces.
 */
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);

const hijo = spawn(require('electron'), [join(raiz, 'node_modules/vitest/vitest.mjs'), 'run', ...process.argv.slice(2)], {
  cwd: raiz,
  stdio: 'inherit',
  env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
});
hijo.on('exit', (codigo) => process.exit(codigo ?? 1));
