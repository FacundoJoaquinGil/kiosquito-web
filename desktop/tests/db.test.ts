import fs from 'fs';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { ErrorDominio } from '../src/shared/errores';
import { abrirBase, comprobarIntegridad, type Base } from '../src/main/db/conexion';
import { MIGRACIONES } from '../src/main/db/migraciones';
import { migrar, validarListaMigraciones, versionEsquema, type Migracion } from '../src/main/db/migrador';
import { respaldarAntesDeMigrar } from '../src/main/db/respaldo-previo';
import { carpetaTemporal } from './ayudas';

let temporal: ReturnType<typeof carpetaTemporal>;
let ruta: string;
let db: Base | undefined;

beforeEach(() => {
  temporal = carpetaTemporal();
  ruta = path.join(temporal.ruta, 'kiosquito.db');
});

afterEach(() => {
  db?.close();
  db = undefined;
  temporal.borrar();
});

describe('conexión', () => {
  it('aplica los pragmas obligatorios', () => {
    db = abrirBase(ruta);
    expect(db.pragma('journal_mode', { simple: true })).toBe('wal');
    expect(db.pragma('synchronous', { simple: true })).toBe(2); // FULL
    expect(db.pragma('foreign_keys', { simple: true })).toBe(1);
    expect(db.pragma('busy_timeout', { simple: true })).toBe(5000);
    expect(db.pragma('temp_store', { simple: true })).toBe(2); // MEMORY
  });

  it('abre en solo lectura una base existente y rechaza una inexistente', () => {
    db = abrirBase(ruta);
    db.close();
    db = abrirBase(ruta, { soloLectura: true });
    expect(() => db?.exec('CREATE TABLE x (a INTEGER)')).toThrow();
    expect(() => abrirBase(path.join(temporal.ruta, 'no-existe.db'), { soloLectura: true })).toThrow();
  });

  it('informa integridad correcta en una base sana', () => {
    db = abrirBase(ruta);
    expect(comprobarIntegridad(db)).toBe('ok');
    expect(comprobarIntegridad(db, true)).toBe('ok');
  });
});

describe('migrador', () => {
  it('lleva una base vacía a la última versión', async () => {
    db = abrirBase(ruta);
    const resultado = await migrar(db, MIGRACIONES);
    expect(resultado).toEqual({ desde: 0, hasta: MIGRACIONES.length, aplicadas: MIGRACIONES.map((m) => m.nombre) });
    expect(versionEsquema(db)).toBe(MIGRACIONES.length);
  });

  it('no hace nada si la base ya está al día', async () => {
    db = abrirBase(ruta);
    await migrar(db, MIGRACIONES);
    const resultado = await migrar(db, MIGRACIONES);
    expect(resultado.aplicadas).toEqual([]);
  });

  it('rechaza una base creada por una versión más nueva sin modificarla', async () => {
    db = abrirBase(ruta);
    db.pragma(`user_version = ${MIGRACIONES.length + 5}`);
    await expect(migrar(db, MIGRACIONES)).rejects.toSatisfy(
      (error: unknown) => error instanceof ErrorDominio && error.codigo === 'BASE_MAS_NUEVA',
    );
    expect(versionEsquema(db)).toBe(MIGRACIONES.length + 5);
  });

  it('revierte una migración fallida y deja la versión anterior', async () => {
    db = abrirBase(ruta);
    const lista: Migracion[] = [
      ...MIGRACIONES,
      { version: MIGRACIONES.length + 1, nombre: 'rota', sql: 'CREATE TABLE a (x INTEGER) STRICT; INSERT INTO tabla_inexistente VALUES (1);' },
    ];
    await expect(migrar(db, lista)).rejects.toThrow();
    expect(versionEsquema(db)).toBe(MIGRACIONES.length);
    const tabla = db.prepare("SELECT name FROM sqlite_master WHERE name = 'a'").get();
    expect(tabla).toBeUndefined();
  });

  it('respalda antes de migrar una base con datos, y no antes de crear una nueva', async () => {
    db = abrirBase(ruta);
    const llamadas: number[] = [];
    await migrar(db, MIGRACIONES, { respaldarAntes: (version) => void llamadas.push(version) });
    expect(llamadas).toEqual([]);

    const lista: Migracion[] = [...MIGRACIONES, { version: MIGRACIONES.length + 1, nombre: 'nueva', sql: 'CREATE TABLE b (x INTEGER) STRICT;' }];
    await migrar(db, lista, { respaldarAntes: (version) => void llamadas.push(version) });
    expect(llamadas).toEqual([MIGRACIONES.length]);
  });

  it('detecta migraciones mal numeradas', () => {
    expect(() => validarListaMigraciones([{ version: 2, nombre: 'x', sql: '' }])).toThrow(/mal numeradas/);
  });
});

describe('copia previa a la migración', () => {
  it('crea una copia consistente y conserva solo las últimas 3', async () => {
    db = abrirBase(ruta);
    await migrar(db, MIGRACIONES);
    db.prepare("INSERT INTO app_meta (clave, valor) VALUES ('prueba', 'dato')").run();
    const carpeta = path.join(temporal.ruta, 'respaldos');

    let ultima = '';
    for (let i = 0; i < 5; i++) {
      ultima = await respaldarAntesDeMigrar(db, carpeta, 1);
      await new Promise((r) => setTimeout(r, 5));
    }

    const copias = fs.readdirSync(carpeta);
    expect(copias.filter((c) => c.endsWith('.db'))).toHaveLength(3);
    expect(copias.some((c) => c.endsWith('.part'))).toBe(false);

    const copia = abrirBase(ultima, { soloLectura: true });
    expect(copia.prepare("SELECT valor FROM app_meta WHERE clave = 'prueba'").get()).toEqual({ valor: 'dato' });
    copia.close();
  });
});
