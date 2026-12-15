/**
 * Prepara una actualización para publicar.
 *
 *   KIOSQUITO_CLAVE_PRIVADA_ACTUALIZACIONES=… node scripts/publicar-actualizacion.mjs --notas "Qué cambia" [instaladores…]
 *
 * Sin instaladores, toma los de release/ de la versión actual (moderno x64, clásico x64 y clásico ia32).
 * Escribe en publicacion/ cada instalador y su manifiesto firmado:
 *   <variante>-<arch>.json            la última versión (lo que consulta la app)
 *   <variante>-<arch>-<versión>.json  la de esa versión (queda como historial)
 * Después se sube el contenido de publicacion/ a la carpeta CARPETA_ACTUALIZACIONES del servidor
 * de licencias. Ninguna PC instala nada sin que el propietario lo autorice.
 */
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { cargarClavePrivada, firmar } from './firmar.mjs';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
const version = JSON.parse(readFileSync(join(raiz, 'package.json'), 'utf8')).version;
const argumentos = process.argv.slice(2);
const valor = (nombre) => {
  const i = argumentos.indexOf(nombre);
  return i >= 0 ? argumentos[i + 1] : undefined;
};
const notas = valor('--notas');
const salida = valor('--salida') ?? join(raiz, 'publicacion');
const indicados = argumentos.filter((a, i) => !a.startsWith('--') && !['--notas', '--salida'].includes(argumentos[i - 1] ?? ''));

if (!process.env.KIOSQUITO_CLAVE_PRIVADA_ACTUALIZACIONES) {
  console.error('Falta KIOSQUITO_CLAVE_PRIVADA_ACTUALIZACIONES (node scripts/claves-actualizaciones.mjs).');
  process.exit(1);
}
if (!notas) {
  console.error('Falta --notas "Qué cambia en esta versión" (se muestra al propietario antes de instalar).');
  process.exit(1);
}

const clave = cargarClavePrivada(process.env.KIOSQUITO_CLAVE_PRIVADA_ACTUALIZACIONES);
const instaladores =
  indicados.length > 0
    ? indicados
    : readdirSync(join(raiz, 'release'))
        .flatMap((carpeta) => {
          const ruta = join(raiz, 'release', carpeta);
          return statSync(ruta).isDirectory() ? readdirSync(ruta).map((n) => join(ruta, n)) : [];
        })
        .filter((ruta) => basename(ruta).startsWith(`Kiosquito-${version}-`) && ruta.endsWith('.exe'));

if (instaladores.length === 0) {
  console.error(`No hay instaladores de la versión ${version} en release/. Generalos con npm run empaquetar.`);
  process.exit(1);
}

mkdirSync(salida, { recursive: true });
for (const ruta of instaladores) {
  const archivo = basename(ruta);
  const partes = /^Kiosquito-(\d+\.\d+\.\d+)-(moderno|clasico)-(x64|ia32)\.exe$/.exec(archivo);
  if (!partes || !existsSync(ruta)) {
    console.error(`Nombre de instalador inesperado: ${archivo}`);
    process.exit(1);
  }
  const [, v, variante, arch] = partes;
  const contenido = readFileSync(ruta);
  const manifiesto = firmar(
    {
      tipo: 'ACTUALIZACION',
      version: v,
      variante,
      arch,
      archivo,
      tamano: contenido.length,
      sha512: createHash('sha512').update(contenido).digest('base64'),
      notas,
      publicada: new Date().toISOString(),
    },
    clave,
  );
  copyFileSync(ruta, join(salida, archivo));
  const json = JSON.stringify({ manifiesto }, null, 2);
  writeFileSync(join(salida, `${variante}-${arch}-${v}.json`), json);
  writeFileSync(join(salida, `${variante}-${arch}.json`), json);
  console.log(`✓ ${archivo} · ${(contenido.length / 1024 / 1024).toFixed(1)} MB · ${variante}-${arch}.json`);
}
console.log(`\nListo en ${salida}. Subí su contenido a la carpeta de actualizaciones del servidor (CARPETA_ACTUALIZACIONES).`);
