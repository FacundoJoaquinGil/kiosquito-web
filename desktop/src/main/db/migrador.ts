/**
 * Migraciones de esquema.
 *
 * Cada migración es un archivo .sql numerado. La versión aplicada se guarda en
 * PRAGMA user_version. Cada migración corre en su propia transacción: si falla,
 * la base queda exactamente como estaba antes de esa migración.
 */
import { ErrorDominio } from '../../shared/errores';
import type { Base } from './conexion';

export interface Migracion {
  version: number;
  nombre: string;
  sql: string;
}

export interface OpcionesMigrar {
  /** Se ejecuta una sola vez, antes de migrar una base que ya tiene datos. */
  respaldarAntes?: (versionActual: number) => Promise<void> | void;
}

export interface ResultadoMigracion {
  desde: number;
  hasta: number;
  aplicadas: string[];
}

export function versionEsquema(db: Base): number {
  return Number(db.pragma('user_version', { simple: true }));
}

export function validarListaMigraciones(migraciones: readonly Migracion[]): void {
  migraciones.forEach((migracion, indice) => {
    if (migracion.version !== indice + 1) {
      throw new Error(
        `Migraciones mal numeradas: se esperaba la versión ${indice + 1} y se encontró ${migracion.version} (${migracion.nombre})`,
      );
    }
  });
}

export async function migrar(
  db: Base,
  migraciones: readonly Migracion[],
  opciones: OpcionesMigrar = {},
): Promise<ResultadoMigracion> {
  validarListaMigraciones(migraciones);

  const desde = versionEsquema(db);
  const maxima = migraciones.length;

  if (desde > maxima) {
    throw new ErrorDominio(
      'BASE_MAS_NUEVA',
      'Los datos fueron creados con una versión más nueva de Kiosquito. Actualizá el programa para poder abrirlos.',
    );
  }

  const pendientes = migraciones.filter((migracion) => migracion.version > desde);
  if (pendientes.length === 0) return { desde, hasta: desde, aplicadas: [] };

  if (desde > 0 && opciones.respaldarAntes) {
    await opciones.respaldarAntes(desde);
  }

  const aplicadas: string[] = [];
  for (const migracion of pendientes) {
    db.transaction(() => {
      db.exec(migracion.sql);
      db.pragma(`user_version = ${migracion.version}`);
    })();
    aplicadas.push(migracion.nombre);
  }

  return { desde, hasta: maxima, aplicadas };
}
