/**
 * Prueba en Windows de verdad (CI) de lo que depende de la consola de Windows: la huella de la PC
 * para la licencia y el espacio libre en disco por wmic y por PowerShell, el camino del
 * instalador clásico. En la etapa 11 los dos se colgaban en Windows 7 hasta el límite de tiempo.
 *
 *   node scripts/probar-plataforma.mjs
 */
import { build } from 'esbuild';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
if (process.platform !== 'win32') {
  console.log('probar-plataforma: solo en Windows (en la CI corre en windows-latest)');
  process.exit(0);
}

const salida = join(raiz, '.tmp', 'plataforma.mjs');
mkdirSync(dirname(salida), { recursive: true });
await build({
  stdin: {
    contents: `
      export { huellaDeWindows } from './src/main/platform/huella';
      export { espacioLibreDeConsola, espacioLibre } from './src/main/platform/disco';
    `,
    resolveDir: raiz,
    loader: 'ts',
  },
  bundle: true,
  platform: 'node',
  format: 'esm',
  outfile: salida,
  logLevel: 'warning',
});
const plataforma = await import(pathToFileURL(salida).href);

const fallas = [];
async function medir(nombre, funcion, valido) {
  const inicio = Date.now();
  const valor = await funcion();
  const ms = Date.now() - inicio;
  const ok = valido(valor) && ms < 10_000;
  console.log(`  ${ok ? 'OK   ' : 'FALLA'} ${nombre}: ${ms} ms → ${JSON.stringify(valor)}`);
  if (!ok) fallas.push(nombre);
}

console.log('Plataforma Windows:');
await medir('huella de la PC', () => plataforma.huellaDeWindows(), (h) => Boolean(h.placa && h.cpu));
await medir('espacio libre de C: por consola (wmic o PowerShell)', () => plataforma.espacioLibreDeConsola('C:'), (b) => b > 0);
await medir('espacio libre de la carpeta de datos', () => plataforma.espacioLibre(process.env.APPDATA ?? 'C:\\'), (b) => b > 0);

if (fallas.length > 0) {
  console.error(`Fallaron: ${fallas.join(', ')}`);
  process.exit(1);
}
console.log('Plataforma Windows: OK');
