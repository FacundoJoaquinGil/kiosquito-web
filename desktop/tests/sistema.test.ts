import path from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { abrirBase } from '../src/main/db/conexion';
import { MIGRACIONES } from '../src/main/db/migraciones';
import { migrar } from '../src/main/db/migrador';
import { ServicioSistema } from '../src/main/modules/sistema/servicio';
import { ENTORNO_PRUEBA, carpetaTemporal } from './ayudas';

let temporal: ReturnType<typeof carpetaTemporal>;
let ruta: string;

beforeEach(() => {
  temporal = carpetaTemporal();
  ruta = path.join(temporal.ruta, 'kiosquito.db');
});

afterEach(() => temporal.borrar());

async function abrirServicio() {
  const db = abrirBase(ruta);
  await migrar(db, MIGRACIONES);
  return { db, servicio: new ServicioSistema(db, { ...ENTORNO_PRUEBA, rutaBase: ruta }) };
}

describe('sistema', () => {
  it('considera limpio el primer arranque', async () => {
    const { db, servicio } = await abrirServicio();
    expect(servicio.registrarArranque()).toEqual({ cierreAnteriorLimpio: true });
    db.close();
  });

  it('detecta un cierre inesperado y verifica la integridad', async () => {
    let { db, servicio } = await abrirServicio();
    servicio.registrarArranque();
    db.close(); // Simula un corte: se cierra sin marcar cierre limpio.

    ({ db, servicio } = await abrirServicio());
    expect(servicio.registrarArranque()).toEqual({ cierreAnteriorLimpio: false });
    expect(servicio.info().base.cierreAnteriorLimpio).toBe(false);
    db.close();
  });

  it('reconoce un cierre normal', async () => {
    let { db, servicio } = await abrirServicio();
    servicio.registrarArranque();
    servicio.marcarCierreLimpio();
    db.close();

    ({ db, servicio } = await abrirServicio());
    expect(servicio.registrarArranque()).toEqual({ cierreAnteriorLimpio: true });
    db.close();
  });

  it('informa versiones, esquema y tiempo de inicio', async () => {
    const { db, servicio } = await abrirServicio();
    servicio.registrarArranque();
    servicio.registrarVentanaLista(ENTORNO_PRUEBA.inicioProceso + 1234);
    const info = servicio.info();
    expect(info.base.versionEsquema).toBe(MIGRACIONES.length);
    expect(info.versiones.sqlite).toMatch(/^3\.\d+\.\d+$/);
    expect(info.arranqueMs).toBe(1234);
    db.close();
  });
});
