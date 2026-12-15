/**
 * Reemplazo de la base por una copia restaurada.
 *
 * Restaurar tiene dos mitades, para no cambiar nunca la base con la aplicación usándola:
 *   1. Con la app abierta (servicio de copias): se descifra la copia a "kiosquito.db.restaurando",
 *      se comprueba entera y recién entonces se renombra a "kiosquito.db.restaurar" (ese
 *      renombrado es el punto de no retorno). La app se reinicia.
 *   2. Al iniciar, antes de abrir la base (este módulo): la base actual pasa a "kiosquito.db.prev"
 *      junto con su archivo -wal, y la copia ocupa su lugar. Si después no abre o no migra, se
 *      vuelve atrás con `revertirRestauracion`.
 * Nada se borra: una ".prev" anterior se mueve a la carpeta de copias internas.
 */
import fs from 'fs';
import path from 'path';

import Database from 'better-sqlite3';

import { ErrorDominio } from '../../shared/errores';
import { comprobarIntegridad } from './conexion';

/** "KQST": se fija en la migración 0007. */
export const ID_APLICACION = 1263620948;

export const sufijos = {
  preparando: '.restaurando',
  lista: '.restaurar',
  datosLista: '.restaurar.json',
  anterior: '.prev',
} as const;

export interface DatosRestauracion {
  fecha: string;
  copiaCreada: string;
  archivo: string;
}

const marca = () => new Date().toISOString().replace(/[:.]/g, '-');

function mover(origen: string, destino: string): void {
  if (fs.existsSync(origen)) fs.renameSync(origen, destino);
}

/**
 * Comprueba que un archivo sea una base de Kiosquito sana y que esta versión pueda abrirla.
 * Lanza COPIA_INVALIDA o BASE_MAS_NUEVA.
 */
export function verificarBaseRestaurada(ruta: string, versionMaxima: number): void {
  let db: Database.Database | undefined;
  try {
    db = new Database(ruta, { fileMustExist: true });
    const version = Number(db.pragma('user_version', { simple: true }));
    const aplicacion = Number(db.pragma('application_id', { simple: true }));
    const tieneMeta = db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'app_meta'").get() !== undefined;
    if (!tieneMeta || version < 1 || (version >= 7 && aplicacion !== ID_APLICACION) || (aplicacion !== 0 && aplicacion !== ID_APLICACION)) {
      throw new ErrorDominio('COPIA_INVALIDA', 'El archivo descifrado no es una base de Kiosquito.');
    }
    if (version > versionMaxima) {
      throw new ErrorDominio(
        'BASE_MAS_NUEVA',
        'La copia se hizo con una versión más nueva de Kiosquito. Actualizá el programa y volvé a intentar.',
      );
    }
    if (comprobarIntegridad(db, true) !== 'ok') {
      throw new ErrorDominio('COPIA_INVALIDA', 'Los datos de la copia están dañados. Probá con otra copia.');
    }
  } catch (error) {
    if (error instanceof ErrorDominio) throw error;
    throw new ErrorDominio('COPIA_INVALIDA', 'El archivo descifrado no es una base de Kiosquito.');
  } finally {
    db?.close();
  }
}

/** Deja lista la copia descifrada y comprobada para el próximo inicio. */
export function marcarRestauracionLista(rutaBase: string, preparada: string, datos: DatosRestauracion): void {
  fs.writeFileSync(rutaBase + sufijos.datosLista, JSON.stringify(datos));
  fs.renameSync(preparada, rutaBase + sufijos.lista);
}

/**
 * Si hay una restauración lista, la aplica. Devuelve sus datos, o null si no había ninguna.
 * Se llama antes de abrir la base.
 */
export function aplicarRestauracionPendiente(rutaBase: string, carpetaInternas: string): DatosRestauracion | null {
  const lista = rutaBase + sufijos.lista;
  if (!fs.existsSync(lista)) return null;

  let datos: DatosRestauracion = { fecha: new Date().toISOString(), copiaCreada: '', archivo: '' };
  try {
    datos = { ...datos, ...(JSON.parse(fs.readFileSync(rutaBase + sufijos.datosLista, 'utf8')) as Partial<DatosRestauracion>) };
  } catch {
    // Sin datos descriptivos igual se restaura: la copia ya se comprobó antes de quedar lista.
  }

  fs.mkdirSync(carpetaInternas, { recursive: true });
  const anterior = rutaBase + sufijos.anterior;
  const sello = marca();
  for (const extra of ['', '-wal', '-shm']) {
    mover(anterior + extra, path.join(carpetaInternas, `anterior-${sello}.db${extra}`));
  }
  // La base y su -wal viajan juntas: el -wal pertenece a ESA base y no debe quedar junto a la nueva.
  mover(rutaBase, anterior);
  mover(rutaBase + '-wal', anterior + '-wal');
  fs.rmSync(rutaBase + '-shm', { force: true });
  fs.renameSync(lista, rutaBase);
  fs.rmSync(rutaBase + sufijos.datosLista, { force: true });
  return datos;
}

/** La copia restaurada no abrió: se guarda aparte y vuelve la base anterior. */
export function revertirRestauracion(rutaBase: string, carpetaInternas: string): void {
  fs.mkdirSync(carpetaInternas, { recursive: true });
  const sello = marca();
  for (const extra of ['', '-wal', '-shm']) {
    mover(rutaBase + extra, path.join(carpetaInternas, `restauracion-fallida-${sello}.db${extra}`));
  }
  const anterior = rutaBase + sufijos.anterior;
  mover(anterior, rutaBase);
  mover(anterior + '-wal', rutaBase + '-wal');
  fs.rmSync(anterior + '-shm', { force: true });
}
