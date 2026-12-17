/**
 * Genera un instalador de Windows (NSIS).
 *
 *   npm run empaquetar -- moderno            → Electron actual, Windows 10/11 x64
 *   npm run empaquetar -- clasico --arch x64  → Electron 22, Windows 7/8 de 64 bits
 *   npm run empaquetar -- clasico --arch ia32 → Electron 22, Windows 7/8 de 32 bits
 *
 * Arma una carpeta intermedia (.stage) con el código compilado y un package.json mínimo
 * que fija la versión de better-sqlite3 de cada variante, descarga su binario precompilado
 * para la versión de Electron y la arquitectura pedidas, y recién entonces empaqueta.
 */
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { Arch, Platform, build as empaquetar } from 'electron-builder';
import { build as compilarInterfaz } from 'vite';

import { descargarBinarioSqlite, versionesClasicas } from './runtime-clasico.mjs';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
const paquete = JSON.parse(readFileSync(join(raiz, 'package.json'), 'utf8'));
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';

/* ------------------------------ argumentos ------------------------------ */

const argumentos = process.argv.slice(2);
const variante = argumentos.find((a) => !a.startsWith('--')) ?? 'moderno';
const indiceArch = argumentos.indexOf('--arch');
const arquitectura = indiceArch >= 0 ? argumentos[indiceArch + 1] : 'x64';

const PERMITIDAS = { moderno: ['x64'], clasico: ['x64', 'ia32'] };
if (!PERMITIDAS[variante]?.includes(arquitectura)) {
  console.error(`Combinación no soportada: ${variante} ${arquitectura}. Opciones: moderno x64, clasico x64, clasico ia32.`);
  process.exit(1);
}

const versiones =
  variante === 'clasico'
    ? versionesClasicas()
    : { electron: paquete.devDependencies.electron, betterSqlite3: paquete.dependencies['better-sqlite3'] };

console.log(`\nEmpaquetando Kiosquito ${paquete.version} · ${variante} · ${arquitectura} · Electron ${versiones.electron}\n`);

/* ------------------------------ compilación ------------------------------ */

execFileSync(process.execPath, [join(raiz, 'scripts/build-main.mjs')], { cwd: raiz, stdio: 'inherit' });
await compilarInterfaz({ configFile: join(raiz, 'vite.config.mts'), logLevel: 'warn' });

/* ---------------------------- carpeta intermedia ---------------------------- */

const etapa = join(raiz, '.stage', `${variante}-${arquitectura}`);
rmSync(etapa, { recursive: true, force: true });
mkdirSync(etapa, { recursive: true });
cpSync(join(raiz, 'dist'), join(etapa, 'dist'), { recursive: true });

writeFileSync(
  join(etapa, 'package.json'),
  JSON.stringify(
    {
      name: 'kiosquito',
      productName: 'Kiosquito',
      version: paquete.version,
      description: paquete.description,
      author: 'Kiosquito',
      main: 'dist/main/index.cjs',
      dependencies: { 'better-sqlite3': versiones.betterSqlite3 },
    },
    null,
    2,
  ),
);

execFileSync(npm, ['install', '--omit=dev', '--ignore-scripts', '--no-audit', '--no-fund'], {
  cwd: etapa,
  stdio: 'inherit',
  shell: process.platform === 'win32',
});
// better-sqlite3 13+ usa Node-API y ya trae sus binarios (independientes de la versión de Electron).
// La 9.6 del instalador clásico necesita el binario específico para Electron 22.
if (variante === 'clasico') {
  descargarBinarioSqlite(join(etapa, 'node_modules', 'better-sqlite3'), {
    plataforma: 'win32',
    arquitectura,
    electron: versiones.electron,
  });
}

/**
 * Módulos que la app carga de verdad: better-sqlite3 y sus dependencias de ejecución.
 * Se excluyen las herramientas de instalación (prebuild-install, node-addon-api) y todo
 * lo que solo ellas usan: menos archivos para leer desde un disco mecánico.
 */
function modulosDeEjecucion(carpetaModulos) {
  const SOLO_INSTALACION = new Set(['prebuild-install', 'node-addon-api']);
  const necesarios = new Set();
  const visitar = (nombre) => {
    if (necesarios.has(nombre) || SOLO_INSTALACION.has(nombre)) return;
    necesarios.add(nombre);
    const manifiesto = JSON.parse(readFileSync(join(carpetaModulos, nombre, 'package.json'), 'utf8'));
    Object.keys(manifiesto.dependencies ?? {}).forEach(visitar);
  };
  visitar('better-sqlite3');
  return necesarios;
}

const carpetaModulos = join(etapa, 'node_modules');
const necesarios = modulosDeEjecucion(carpetaModulos);
const sobrantes = readdirSync(carpetaModulos)
  .flatMap((nombre) => (nombre.startsWith('@') ? readdirSync(join(carpetaModulos, nombre)).map((sub) => `${nombre}/${sub}`) : [nombre]))
  .filter((nombre) => !nombre.startsWith('.') && !necesarios.has(nombre));
console.log(`Módulos incluidos: ${[...necesarios].join(', ')} · excluidos: ${sobrantes.length}`);

/* ------------------------------ instalador ------------------------------ */

await empaquetar({
  projectDir: etapa,
  targets: Platform.WINDOWS.createTarget(['nsis'], Arch[arquitectura]),
  config: {
    appId: 'ar.kiosquito.escritorio',
    productName: 'Kiosquito',
    electronVersion: versiones.electron,
    directories: { output: join(raiz, 'release', `${variante}-${arquitectura}`), buildResources: join(raiz, 'build') },
    files: [
      'dist/**/*',
      'package.json',
      // Código fuente de SQLite y herramientas de instalación: no hacen falta en el equipo del cliente.
      '!node_modules/better-sqlite3/{deps,src,docs,benchmark}/**',
      // Binarios de otras plataformas que trae better-sqlite3 13+.
      '!node_modules/better-sqlite3/prebuilds/{darwin,linux,linuxmusl}-*.node',
      '!node_modules/better-sqlite3/prebuilds/win32-arm64.node',
      ...sobrantes.map((nombre) => `!node_modules/${nombre}/**`),
    ],
    asar: true,
    asarUnpack: ['**/*.node'],
    npmRebuild: false,
    nodeGypRebuild: false,
    buildDependenciesFromSource: false,
    compression: 'normal',
    afterPack: join(raiz, 'scripts', 'fusibles.cjs'),
    win: {
      target: [{ target: 'nsis', arch: [arquitectura] }],
      // La compilación de medición (etapa 11) lleva la marca en el nombre: no se confunde con una de verdad.
      artifactName: `Kiosquito-\${version}-${variante}-${arquitectura}${process.env.KIOSQUITO_MEDICION === '1' ? '-MEDICION-no-distribuir' : ''}.\${ext}`,
      requestedExecutionLevel: 'asInvoker',
      // Sin esto el ejecutable y los accesos directos llevan el ícono genérico de Electron (etapa 11).
      icon: join(raiz, 'recursos', 'kiosquito.ico'),
    },
    nsis: {
      oneClick: false,
      perMachine: false,
      allowToChangeInstallationDirectory: true,
      // Desinstalar nunca borra los datos del comercio.
      deleteAppDataOnUninstall: false,
      createDesktopShortcut: true,
      createStartMenuShortcut: true,
      shortcutName: 'Kiosquito',
      uninstallDisplayName: 'Kiosquito',
      installerLanguages: ['es_ES'],
      language: '3082',
      installerIcon: join(raiz, 'recursos', 'kiosquito.ico'),
      uninstallerIcon: join(raiz, 'recursos', 'kiosquito.ico'),
    },
  },
});

console.log(`\nInstalador listo en release/${variante}-${arquitectura}\n`);
