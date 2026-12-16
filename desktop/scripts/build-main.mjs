/**
 * Compila el proceso principal y el preload con esbuild.
 *
 * Piso de compatibilidad: Node 16.17 (Electron 22). El mismo resultado corre en el
 * instalador moderno. `better-sqlite3` queda afuera del paquete porque es un módulo
 * nativo que se instala con la versión que corresponde a cada instalador.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { build, context } from 'esbuild';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
const paquete = JSON.parse(readFileSync(join(raiz, 'package.json'), 'utf8'));
const vigilar = process.argv.includes('--watch');
const produccion = !vigilar;

const comun = {
  bundle: true,
  format: 'cjs',
  external: ['electron', 'better-sqlite3'],
  loader: { '.sql': 'text' },
  define: {
    __VERSION_APP__: JSON.stringify(paquete.version),
    // Licencias (etapa 9): dirección del servidor y claves públicas "kid:base64,…" (npm run claves en
    // licencias/). Sin ellas, el instalador no puede activar licencias: queda en modo consulta.
    __URL_LICENCIAS__: JSON.stringify(process.env.KIOSQUITO_URL_LICENCIAS ?? ''),
    __CLAVES_LICENCIAS__: JSON.stringify(process.env.KIOSQUITO_CLAVE_PUBLICA_LICENCIAS ?? ''),
    // Actualizaciones (etapa 10): carpeta pública (por defecto, <servidor de licencias>/actualizaciones)
    // y clave pública de la firma de los manifiestos (node scripts/claves-actualizaciones.mjs).
    __URL_ACTUALIZACIONES__: JSON.stringify(process.env.KIOSQUITO_URL_ACTUALIZACIONES ?? ''),
    // Compilación de medición (etapa 11): funciona sin licencia 30 días y mide tiempos y memoria.
    // Solo se arma a mano en GitHub (workflow_dispatch con medicion = true). No se distribuye.
    __MEDICION__: JSON.stringify(process.env.KIOSQUITO_MEDICION === '1'),
    __FECHA_COMPILACION__: JSON.stringify(new Date().toISOString()),
    __CLAVES_ACTUALIZACIONES__: JSON.stringify(process.env.KIOSQUITO_CLAVE_PUBLICA_ACTUALIZACIONES ?? ''),
  },
  minify: produccion,
  sourcemap: !produccion,
  legalComments: 'none',
  logLevel: 'info',
};

const configuraciones = [
  {
    ...comun,
    entryPoints: [join(raiz, 'src/main/index.ts')],
    outfile: join(raiz, 'dist/main/index.cjs'),
    platform: 'node',
    target: 'node16.17',
  },
  {
    ...comun,
    entryPoints: [join(raiz, 'src/preload/index.ts')],
    outfile: join(raiz, 'dist/preload/index.cjs'),
    // El preload con sandbox corre en el motor de la interfaz, con un require limitado a 'electron'.
    platform: 'browser',
    target: 'chrome108',
  },
];

if (vigilar) {
  for (const configuracion of configuraciones) {
    const ctx = await context(configuracion);
    await ctx.watch();
  }
} else {
  await Promise.all(configuraciones.map((configuracion) => build(configuracion)));
}
