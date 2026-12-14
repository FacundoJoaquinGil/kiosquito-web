/**
 * Copia de seguridad interna antes de migrar el esquema.
 *
 * Usa la API de backup en línea de SQLite (copia consistente aunque la base esté abierta)
 * y conserva solo las últimas copias. Queda en la carpeta de datos, con la misma
 * protección que la base original; las copias cifradas para el comerciante son otra
 * función (módulo de respaldos, etapa 8).
 */
import fs from 'fs';
import path from 'path';

import type { Base } from './conexion';

const COPIAS_CONSERVADAS = 3;
const PREFIJO = 'pre-migracion-v';

export async function respaldarAntesDeMigrar(db: Base, carpeta: string, versionActual: number): Promise<string> {
  fs.mkdirSync(carpeta, { recursive: true });
  const marca = new Date().toISOString().replace(/[:.]/g, '-');
  const destino = path.join(carpeta, `${PREFIJO}${versionActual}-${marca}.db`);
  const temporal = `${destino}.part`;

  await db.backup(temporal);
  fs.renameSync(temporal, destino);
  rotar(carpeta);
  return destino;
}

function rotar(carpeta: string): void {
  const copias = fs
    .readdirSync(carpeta)
    .filter((nombre) => nombre.startsWith(PREFIJO) && nombre.endsWith('.db'))
    .sort();
  for (const sobrante of copias.slice(0, Math.max(0, copias.length - COPIAS_CONSERVADAS))) {
    fs.rmSync(path.join(carpeta, sobrante), { force: true });
  }
}
