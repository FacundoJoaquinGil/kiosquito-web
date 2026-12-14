/**
 * Prueba de humo para el runtime del instalador clásico (Electron 22: Node 16.17,
 * better-sqlite3 9.6, SQLite 3.45). Se ejecuta con `npm run test:clasico`.
 * Verifica que el código del proceso principal, compilado con el piso de
 * compatibilidad, funciona de verdad en ese runtime.
 */
import assert from 'assert';
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';

import { abrirBase, comprobarIntegridad } from '../../src/main/db/conexion';
import { MIGRACIONES } from '../../src/main/db/migraciones';
import { migrar, versionEsquema } from '../../src/main/db/migrador';
import { respaldarAntesDeMigrar } from '../../src/main/db/respaldo-previo';
import { crearProcesador } from '../../src/main/ipc/procesador';
import { ServicioSistema } from '../../src/main/modules/sistema/servicio';

async function principal(): Promise<void> {
  const carpeta = fs.mkdtempSync(path.join(os.tmpdir(), 'kiosquito-clasico-'));
  const ruta = path.join(carpeta, 'kiosquito.db');
  const entorno = {
    version: 'humo',
    variante: 'clasico' as const,
    rutaBase: ruta,
    inicioProceso: Date.now(),
    plataforma: { sistema: os.type(), release: os.release(), arquitectura: process.arch, memoriaTotalMb: 0 },
    versiones: { electron: process.versions.electron ?? '', chrome: '', node: process.versions.node },
  };

  try {
    // 1. Base nueva: pragmas y migraciones.
    let db = abrirBase(ruta);
    assert.strictEqual(db.pragma('journal_mode', { simple: true }), 'wal');
    await migrar(db, MIGRACIONES);
    assert.strictEqual(versionEsquema(db), MIGRACIONES.length);

    // 2. Arranque, cierre inesperado y detección.
    let servicio = new ServicioSistema(db, entorno);
    assert.deepStrictEqual(servicio.registrarArranque(), { cierreAnteriorLimpio: true });
    db.close();
    db = abrirBase(ruta);
    servicio = new ServicioSistema(db, entorno);
    assert.deepStrictEqual(servicio.registrarArranque(), { cierreAnteriorLimpio: false });
    assert.strictEqual(comprobarIntegridad(db, true), 'ok');

    // 3. IPC con validación Zod en Node 16.
    const procesar = crearProcesador({
      manejadores: { 'sistema:info': () => servicio.info() },
      rolActual: () => null,
      remitenteValido: (r) => r.id === 1,
      registrarError: () => undefined,
    });
    const respuesta = await procesar('sistema:info', { id: 1, url: 'app://kiosquito/' }, undefined);
    assert.ok(respuesta.ok, 'sistema:info debería responder');
    const invalida = await procesar('sistema:info', { id: 1, url: 'app://kiosquito/' }, { x: 1 });
    assert.ok(!invalida.ok && invalida.error.codigo === 'ENTRADA_INVALIDA');

    // 4. Copia previa con la API de backup y serialización en memoria (respaldos cifrados, etapa 8).
    const copia = await respaldarAntesDeMigrar(db, path.join(carpeta, 'respaldos'), 1);
    assert.ok(fs.existsSync(copia));
    assert.ok(db.serialize().length > 0);

    // 5. Hash de contraseñas sin módulos nativos (etapa 2).
    const clave = crypto.scryptSync('contraseña', crypto.randomBytes(16), 32, { N: 16384, r: 8, p: 1 });
    assert.strictEqual(clave.length, 32);

    const sqlite = servicio.info().versiones.sqlite;
    servicio.marcarCierreLimpio();
    db.close();
    console.log(
      `Prueba de humo del instalador clásico: OK · Electron ${process.versions.electron} · Node ${process.versions.node} · SQLite ${sqlite}`,
    );
  } finally {
    fs.rmSync(carpeta, { recursive: true, force: true });
  }
}

principal().catch((error: unknown) => {
  console.error('Prueba de humo del instalador clásico: FALLÓ');
  console.error(error);
  process.exit(1);
});
