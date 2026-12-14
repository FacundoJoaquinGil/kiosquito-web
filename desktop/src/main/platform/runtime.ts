/**
 * Diferencias entre los dos instaladores.
 *
 * - "clasico": Electron 22 (Chromium 108, Node 16.17) para Windows 7/8 y equipos de 32 bits.
 * - "moderno": Electron actual para Windows 10/11 x64.
 *
 * Toda decisión que dependa de la versión de Electron pasa por este archivo,
 * así el resto del código no pregunta por versiones.
 */
export type Variante = 'moderno' | 'clasico';

const ULTIMA_VERSION_CLASICA = 22;

export function versionMayorElectron(): number {
  return Number((process.versions.electron ?? '0').split('.')[0]);
}

export function varianteActual(): Variante {
  return versionMayorElectron() <= ULTIMA_VERSION_CLASICA ? 'clasico' : 'moderno';
}
