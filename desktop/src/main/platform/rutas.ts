/**
 * Ubicaciones en disco. Los datos del comercio viven siempre fuera de la carpeta
 * de instalación, para que reinstalar o desinstalar no los toque.
 */
import fs from 'fs';
import path from 'path';

export interface Rutas {
  /** Carpeta de datos del comercio: %APPDATA%\Kiosquito\data */
  datos: string;
  /** Archivo de la base SQLite. */
  base: string;
  /** Copias automáticas previas a una migración de esquema. */
  respaldosInternos: string;
  /** Copias de seguridad cifradas guardadas en esta PC (y las pendientes de pasar al pendrive). */
  copias: string;
  /** Instaladores descargados y estado de las actualizaciones (fuera de la base). */
  actualizaciones: string;
  /** Licencia firmada de esta PC. Fuera de la base: una copia de seguridad no la lleva. */
  licencia: string;
  /** Archivos de registro de eventos. */
  registros: string;
  /** Interfaz compilada (servida por el protocolo app://). */
  renderer: string;
  /** Script de preload compilado. */
  preload: string;
}

/**
 * @param carpetaUsuario `app.getPath('userData')`
 * @param carpetaCompilada carpeta `dist/main` donde corre el proceso principal
 * @param datosForzados carpeta de datos alternativa (solo desarrollo y pruebas)
 */
export function resolverRutas(
  carpetaUsuario: string,
  carpetaCompilada: string,
  datosForzados?: string,
): Rutas {
  const datos = datosForzados ?? path.join(carpetaUsuario, 'data');
  return {
    datos,
    base: path.join(datos, 'kiosquito.db'),
    respaldosInternos: path.join(datos, 'respaldos-internos'),
    // Fuera de la carpeta de datos; con una carpeta forzada (pruebas), dentro de ella.
    copias: datosForzados ? path.join(datos, 'copias') : path.join(carpetaUsuario, 'copias'),
    actualizaciones: datosForzados ? path.join(datos, 'actualizaciones') : path.join(carpetaUsuario, 'actualizaciones'),
    licencia: datosForzados ? path.join(datos, 'licencia.json') : path.join(carpetaUsuario, 'licencia.json'),
    registros: path.join(carpetaUsuario, 'registros'),
    renderer: path.join(carpetaCompilada, '..', 'renderer'),
    preload: path.join(carpetaCompilada, '..', 'preload', 'index.cjs'),
  };
}

export function crearCarpetas(rutas: Rutas): void {
  for (const carpeta of [rutas.datos, rutas.respaldosInternos, rutas.registros]) {
    fs.mkdirSync(carpeta, { recursive: true });
  }
}
