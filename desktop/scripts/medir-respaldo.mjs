/**
 * Mide la copia cifrada y la restauración con una base de varios años simulados.
 *   node scripts/medir-respaldo.mjs [años=3] [ventasPorDia=300]
 * Corre con el Node de Electron (ELECTRON_RUN_AS_NODE), igual que las pruebas.
 */
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { build } from 'esbuild';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const salida = join(raiz, '.tmp', 'medir-respaldo.cjs');

await build({
  entryPoints: [join(raiz, 'tests/medicion/respaldo-grande.ts')],
  outfile: salida,
  bundle: true,
  platform: 'node',
  target: 'node16.17',
  format: 'cjs',
  external: ['electron', 'better-sqlite3'],
  loader: { '.sql': 'text' },
  logLevel: 'warning',
});

// Se genera en un proceso y se mide en otro, para que la memoria medida sea solo la de la copia.
const carpeta = join(raiz, '.tmp', 'medicion');
const correr = (...args) =>
  spawnSync(require('electron'), ['--expose-gc', salida, ...args], {
    cwd: raiz,
    stdio: 'inherit',
    env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
  }).status;
const [anios = '3', ventas = '300'] = process.argv.slice(2);
if (!process.argv.includes('--solo-medir') && correr('generar', carpeta, anios, ventas) !== 0) process.exit(1);
process.exit(correr('medir', carpeta) ?? 1);
