import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

import pg from 'pg';

/** Carpeta del paquete (funciona igual desde src/ con tsx y desde dist/ compilado). */
export const RAIZ = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

export type Pool = pg.Pool;
export type Cliente = pg.PoolClient;

export function crearPool(url: string): Pool {
  return new pg.Pool({ connectionString: url, max: 10 });
}

/** Ejecuta `trabajo` en una transacción; si falla, se revierte entera. */
export async function enTransaccion<T>(pool: Pool, trabajo: (cliente: Cliente) => Promise<T>): Promise<T> {
  const cliente = await pool.connect();
  try {
    await cliente.query('BEGIN');
    const resultado = await trabajo(cliente);
    await cliente.query('COMMIT');
    return resultado;
  } catch (error) {
    await cliente.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    cliente.release();
  }
}

/**
 * Aplica las migraciones de migraciones/*.sql que falten, cada una en su transacción.
 * Un candado de PostgreSQL evita que dos instancias migren a la vez.
 */
export async function migrar(pool: Pool): Promise<string[]> {
  const carpeta = path.join(RAIZ, 'migraciones');
  const archivos = fs.readdirSync(carpeta).filter((n) => /^\d{4}_.+\.sql$/.test(n)).sort();
  const aplicadas: string[] = [];
  const cliente = await pool.connect();
  try {
    await cliente.query('SELECT pg_advisory_lock(42424242)');
    await cliente.query(
      'CREATE TABLE IF NOT EXISTS esquema_migraciones (nombre TEXT PRIMARY KEY, aplicada_en TIMESTAMPTZ NOT NULL DEFAULT now())',
    );
    const hechas = new Set((await cliente.query<{ nombre: string }>('SELECT nombre FROM esquema_migraciones')).rows.map((r) => r.nombre));
    for (const archivo of archivos) {
      if (hechas.has(archivo)) continue;
      await cliente.query('BEGIN');
      try {
        await cliente.query(fs.readFileSync(path.join(carpeta, archivo), 'utf8'));
        await cliente.query('INSERT INTO esquema_migraciones (nombre) VALUES ($1)', [archivo]);
        await cliente.query('COMMIT');
      } catch (error) {
        await cliente.query('ROLLBACK');
        throw error;
      }
      aplicadas.push(archivo);
    }
  } finally {
    await cliente.query('SELECT pg_advisory_unlock(42424242)').catch(() => undefined);
    cliente.release();
  }
  return aplicadas;
}
