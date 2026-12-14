/**
 * Prueba de humo con el runtime del instalador clásico: Node 16.17 de Electron 22
 * y better-sqlite3 9.6. Compila tests/clasico/humo.ts con el mismo piso que la app
 * y lo ejecuta con ELECTRON_RUN_AS_NODE.
 */
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { build } from 'esbuild';

import { carpetaClasica, prepararRuntimeClasico } from './runtime-clasico.mjs';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
const paquete = JSON.parse(readFileSync(join(raiz, 'package.json'), 'utf8'));
// Dentro de runtimes/clasico, para que `require('better-sqlite3')` resuelva la 9.6 y no la del proyecto.
const salida = join(carpetaClasica, '.tmp', 'humo-clasico.cjs');

const electron = prepararRuntimeClasico();

await build({
  entryPoints: [join(raiz, 'tests/clasico/humo.ts')],
  outfile: salida,
  bundle: true,
  platform: 'node',
  target: 'node16.17',
  format: 'cjs',
  external: ['electron', 'better-sqlite3'],
  loader: { '.sql': 'text' },
  define: { __VERSION_APP__: JSON.stringify(paquete.version) },
  logLevel: 'warning',
});

const resultado = spawnSync(electron, [salida], {
  stdio: 'inherit',
  env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
});
process.exit(resultado.status ?? 1);
