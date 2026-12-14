/**
 * Fusibles de Electron, aplicados al ejecutable después de empaquetar.
 * Cierran vías para usar el ejecutable firmado de Kiosquito como un Node genérico
 * o para cargar código fuera del paquete de la aplicación.
 * Solo se usan fusibles que existen también en Electron 22 (instalador clásico).
 */
const path = require('node:path');
const { flipFuses, FuseVersion, FuseV1Options } = require('@electron/fuses');

exports.default = async function aplicarFusibles(contexto) {
  if (contexto.electronPlatformName !== 'win32') return;
  const ejecutable = path.join(contexto.appOutDir, `${contexto.packager.appInfo.productFilename}.exe`);

  await flipFuses(ejecutable, {
    version: FuseVersion.V1,
    [FuseV1Options.RunAsNode]: false,
    [FuseV1Options.EnableNodeOptionsEnvironmentVariable]: false,
    [FuseV1Options.EnableNodeCliInspectArguments]: false,
    [FuseV1Options.OnlyLoadAppFromAsar]: true,
  });
};
