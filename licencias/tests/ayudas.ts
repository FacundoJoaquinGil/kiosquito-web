import { generateKeyPairSync, createHash } from 'crypto';

import pg from 'pg';

import { crearPool, migrar, type Pool } from '../src/db.js';
import type { Huella } from '../src/huella.js';

/** Base nueva por archivo de prueba, dentro del clúster temporal. */
export async function baseDePrueba(nombre: string): Promise<{ pool: Pool; cerrar: () => Promise<void> }> {
  const raiz = process.env.KIOSQUITO_PG_PRUEBAS!;
  const admin = new pg.Client({ connectionString: raiz });
  await admin.connect();
  await admin.query(`DROP DATABASE IF EXISTS ${nombre}`);
  await admin.query(`CREATE DATABASE ${nombre}`);
  await admin.end();
  const url = new URL(raiz);
  url.pathname = `/${nombre}`;
  const pool = crearPool(url.toString());
  await migrar(pool);
  return { pool, cerrar: () => pool.end() };
}

export function clavePrivadaPrueba(): string {
  return generateKeyPairSync('ed25519').privateKey.export({ format: 'pem', type: 'pkcs8' }).toString();
}

const h = (texto: string) => createHash('sha256').update(texto).digest('hex');

/** Huella de una PC de prueba ("pc1", "pc2"…). */
export function huella(pc: string, cambios: Partial<Record<keyof Huella, string | null>> = {}): Huella {
  const base: Huella = { placa: h(`${pc}-placa`), cpu: h(`${pc}-cpu`), disco: h(`${pc}-disco`) };
  for (const [k, v] of Object.entries(cambios)) base[k as keyof Huella] = v === null ? null : h(v);
  return base;
}

export const APP = { version: '0.1.0', variante: 'moderno' as const };
