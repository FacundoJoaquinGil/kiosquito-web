/**
 * Conexión SQLite. Una sola conexión de escritura vive en el proceso principal;
 * los workers (respaldos, exportaciones) abren conexiones de solo lectura.
 */
import Database from 'better-sqlite3';

export type Base = Database.Database;

export interface OpcionesConexion {
  soloLectura?: boolean;
}

/**
 * Pragmas obligatorios:
 * - WAL: lecturas y escrituras no se bloquean entre sí.
 * - synchronous=FULL: una venta confirmada sobrevive a un corte de luz
 *   (con NORMAL, en WAL, las últimas transacciones pueden perderse).
 * - foreign_keys: SQLite no las aplica si no se activan en cada conexión.
 * - temp_store y cache_size: menos accesos a disco en equipos con disco mecánico.
 * - journal_size_limit: el archivo -wal no crece sin control.
 */
export function abrirBase(ruta: string, opciones: OpcionesConexion = {}): Base {
  const soloLectura = opciones.soloLectura ?? false;
  const db = new Database(ruta, { readonly: soloLectura, fileMustExist: soloLectura });

  try {
    if (!soloLectura) {
      const modo = String(db.pragma('journal_mode = WAL', { simple: true }));
      if (modo !== 'wal' && ruta !== ':memory:') {
        throw new Error(`No se pudo activar el modo WAL (modo actual: ${modo})`);
      }
      db.pragma('journal_size_limit = 16777216');
    }
    db.pragma('synchronous = FULL');
    db.pragma('foreign_keys = ON');
    db.pragma('busy_timeout = 5000');
    db.pragma('temp_store = MEMORY');
    db.pragma('cache_size = -12000');
  } catch (error) {
    db.close();
    throw error;
  }

  return db;
}

/** Comprobación rápida de integridad. Devuelve 'ok' o la descripción del problema. */
export function comprobarIntegridad(db: Base, completa = false): string {
  const filas = db.pragma(completa ? 'integrity_check' : 'quick_check') as Array<Record<string, string>>;
  const mensajes = filas.map((fila) => Object.values(fila)[0] ?? '');
  return mensajes.length === 1 && mensajes[0] === 'ok' ? 'ok' : mensajes.join('; ');
}
