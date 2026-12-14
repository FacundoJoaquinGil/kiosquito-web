/**
 * Prepara runtimes/clasico: Electron 22 y better-sqlite3 9.6 con su binario para Electron 22.
 * Se instala sin scripts y se descarga el binario precompilado con prebuild-install,
 * porque better-sqlite3 9.6 no trae binarios para el Node del sistema.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const carpetaClasica = join(dirname(fileURLToPath(import.meta.url)), '..', 'runtimes', 'clasico');
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';

export function versionesClasicas() {
  const paquete = JSON.parse(readFileSync(join(carpetaClasica, 'package.json'), 'utf8'));
  return { electron: paquete.devDependencies.electron, betterSqlite3: paquete.dependencies['better-sqlite3'] };
}

/**
 * Descarga el binario precompilado de better-sqlite3 9.x para una versión de Electron
 * (usa el prebuild-install que trae como dependencia esa versión).
 * @param carpetaModulo carpeta node_modules/better-sqlite3
 */
export function descargarBinarioSqlite(
  carpetaModulo,
  { plataforma = process.platform, arquitectura = process.arch, electron = versionesClasicas().electron } = {},
) {
  const prebuild = join(carpetaModulo, '..', 'prebuild-install', 'bin.js');
  execFileSync(
    process.execPath,
    [prebuild, '--runtime', 'electron', '--target', electron, '--arch', arquitectura, '--platform', plataforma, '--verbose'],
    { cwd: carpetaModulo, stdio: 'inherit', shell: false },
  );
}

export function prepararRuntimeClasico() {
  const modulos = join(carpetaClasica, 'node_modules');
  if (!existsSync(join(modulos, 'electron', 'path.txt'))) {
    execFileSync(npm, ['install', '--ignore-scripts', '--no-audit', '--no-fund'], {
      cwd: carpetaClasica,
      stdio: 'inherit',
      shell: process.platform === 'win32',
    });
    execFileSync(process.execPath, [join(modulos, 'electron', 'install.js')], { cwd: carpetaClasica, stdio: 'inherit' });
  }
  if (!existsSync(join(modulos, 'better-sqlite3', 'build', 'Release', 'better_sqlite3.node'))) {
    descargarBinarioSqlite(join(modulos, 'better-sqlite3'));
  }
  return createRequire(join(carpetaClasica, 'package.json'))('electron');
}
