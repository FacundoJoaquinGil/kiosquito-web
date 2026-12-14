/**
 * Paso posterior a `npm ci` (los scripts de instalación están desactivados en .npmrc):
 * descarga el binario de Electron para este sistema. No compila nada.
 */
import { execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');

execFileSync(process.execPath, [join(raiz, 'node_modules', 'electron', 'install.js')], { cwd: raiz, stdio: 'inherit' });
console.log('Listo: Electron descargado. Ya podés usar npm run dev, npm test y npm run empaquetar.');
