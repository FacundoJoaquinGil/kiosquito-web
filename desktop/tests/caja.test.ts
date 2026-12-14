/**
 * Etapa 4: caja.
 * Reglas: una sola caja abierta; solo efectivo; el esperado es monto inicial + movimientos
 * de la sesión (aunque dure varios días); el historial y las sesiones cerradas no cambian.
 */
import path from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import type { PaginaMovimientosCaja, PaginaSesionesCaja } from '../src/shared/contratos';
import type { Resultado } from '../src/shared/errores';
import type { MovimientoRegistro, SesionCaja } from '../src/shared/modelos';
import { abrirBase, type Base } from '../src/main/db/conexion';
import { MIGRACIONES } from '../src/main/db/migraciones';
import { migrar } from '../src/main/db/migrador';
import { crearProcesador } from '../src/main/ipc/procesador';
import { crearManejadores } from '../src/main/modules';
import { ServicioSistema } from '../src/main/modules/sistema/servicio';
import { Sesion } from '../src/main/sesion';
import { ENTORNO_PRUEBA, carpetaTemporal } from './ayudas';

const ORIGEN = { id: 1, url: 'app://kiosquito/index.html' };
const PROPIETARIO = 'mostrador-2026';
const EMPLEADO = 'caja7731';

let carpeta: ReturnType<typeof carpetaTemporal>;
let db: Base;
let procesar: ReturnType<typeof crearProcesador>;
let reloj: Date;

function llamar(canal: string, entrada?: unknown): Promise<Resultado<unknown>> {
  return procesar(canal, ORIGEN, entrada);
}

async function datos<T>(canal: string, entrada?: unknown): Promise<T> {
  const resultado = await llamar(canal, entrada);
  if (!resultado.ok) throw new Error(`${canal}: ${resultado.error.codigo} ${resultado.error.mensaje}`);
  return resultado.datos as T;
}

async function error(canal: string, entrada?: unknown): Promise<string> {
  const resultado = await llamar(canal, entrada);
  if (resultado.ok) throw new Error(`${canal} debía fallar`);
  return resultado.error.codigo;
}

async function como(rol: 'OWNER' | 'EMPLOYEE'): Promise<void> {
  await datos('acceso:cerrarSesion');
  await datos('acceso:iniciarSesion', { rol, contrasena: rol === 'OWNER' ? PROPIETARIO : EMPLEADO });
}

const abrir = (montoInicialCentavos: number, nota = '') => datos<SesionCaja>('caja:abrir', { montoInicialCentavos, nota });
const ingreso = (importeCentavos: number, descripcion = 'Cambio') =>
  datos<SesionCaja>('caja:registrar', { tipo: 'INGRESO', importeCentavos, descripcion });
const egreso = (importeCentavos: number, descripcion = 'Pago a proveedor') =>
  datos<SesionCaja>('caja:registrar', { tipo: 'EGRESO', importeCentavos, descripcion });
const cerrar = (contadoCentavos: number, nota = '') => datos<SesionCaja>('caja:cerrar', { contadoCentavos, nota });

/** El invariante, leído directo de la base, para todas las sesiones. */
function verificarInvariante(): void {
  const sesiones = db.prepare('SELECT * FROM sesiones_caja').all() as {
    id: number;
    estado: string;
    monto_inicial_centavos: number;
    esperado_centavos: number | null;
    contado_centavos: number | null;
    diferencia_centavos: number | null;
  }[];
  expect(sesiones.filter((s) => s.estado === 'ABIERTA').length).toBeLessThanOrEqual(1);
  for (const sesion of sesiones) {
    const { suma } = db
      .prepare('SELECT coalesce(sum(importe_centavos), 0) AS suma FROM movimientos_caja WHERE sesion_id = ?')
      .get(sesion.id) as { suma: number };
    if (sesion.estado === 'CERRADA') {
      expect(sesion.esperado_centavos).toBe(sesion.monto_inicial_centavos + suma);
      expect(sesion.diferencia_centavos).toBe(sesion.contado_centavos! - sesion.esperado_centavos!);
    }
  }
}

beforeEach(async () => {
  carpeta = carpetaTemporal();
  const rutaBase = path.join(carpeta.ruta, 'kiosquito.db');
  db = abrirBase(rutaBase);
  await migrar(db, MIGRACIONES);
  const sesion = new Sesion();
  reloj = new Date('2026-12-14T11:00:00Z');
  procesar = crearProcesador({
    manejadores: crearManejadores(db, new ServicioSistema(db, { ...ENTORNO_PRUEBA, rutaBase }), sesion, {
      fecha: () => reloj,
    }),
    rolActual: () => sesion.rol(),
    remitenteValido: (r) => r.id === ORIGEN.id,
    registrarError: () => undefined,
  });
  await datos('comercio:configurar', {
    comercio: { nombre: 'Kiosco', propietario: 'Ana', cuit: '', direccion: '', telefono: '' },
    contrasenaPropietario: PROPIETARIO,
    contrasenaEmpleado: EMPLEADO,
  });
});

afterEach(() => {
  verificarInvariante();
  db.close();
  carpeta.borrar();
});

describe('apertura', () => {
  it('empieza cerrada y se abre con un monto inicial', async () => {
    expect(await datos('caja:estado')).toEqual({ sesion: null });
    const sesion = await abrir(2000000, 'Cambio del día');
    expect(sesion).toMatchObject({
      estado: 'ABIERTA',
      abiertaPor: 'OWNER',
      montoInicialCentavos: 2000000,
      notaApertura: 'Cambio del día',
      esperadoCentavos: 2000000,
      totales: { ingresosCentavos: 0, egresosCentavos: 0, cantidadMovimientos: 0 },
    });
    expect((await datos<{ sesion: SesionCaja }>('caja:estado')).sesion.id).toBe(sesion.id);
  });

  it('solo puede haber una caja abierta, aunque se pida dos veces a la vez', async () => {
    const resultados = await Promise.all([
      llamar('caja:abrir', { montoInicialCentavos: 100, nota: '' }),
      llamar('caja:abrir', { montoInicialCentavos: 200, nota: '' }),
    ]);
    expect(resultados.filter((r) => r.ok)).toHaveLength(1);
    expect(resultados.find((r) => !r.ok)).toMatchObject({ error: { codigo: 'CAJA_YA_ABIERTA' } });
  });

  it('el empleado puede abrir la caja', async () => {
    await como('EMPLOYEE');
    expect((await abrir(0)).abiertaPor).toBe('EMPLOYEE');
  });

  it('rechaza montos negativos o con decimales de centavo', async () => {
    expect(await error('caja:abrir', { montoInicialCentavos: -1, nota: '' })).toBe('ENTRADA_INVALIDA');
    expect(await error('caja:abrir', { montoInicialCentavos: 10.5, nota: '' })).toBe('ENTRADA_INVALIDA');
  });
});

describe('ingresos y egresos', () => {
  it('sin caja abierta no se registra nada', async () => {
    expect(await error('caja:registrar', { tipo: 'INGRESO', importeCentavos: 100, descripcion: 'x' })).toBe('CAJA_CERRADA');
    expect(await error('caja:cerrar', { contadoCentavos: 0, nota: '' })).toBe('CAJA_CERRADA');
  });

  it('suma ingresos, resta egresos y calcula el esperado', async () => {
    await abrir(1000000);
    await ingreso(500000, 'Cambio del banco');
    const sesion = await egreso(350000, 'Compra de bolsas');
    expect(sesion.totales).toMatchObject({ ingresosCentavos: 500000, egresosCentavos: 350000, cantidadMovimientos: 2 });
    expect(sesion.esperadoCentavos).toBe(1150000);

    const { movimientos } = await datos<PaginaMovimientosCaja>('caja:movimientos', { sesionId: sesion.id });
    expect(movimientos.map((m) => [m.tipo, m.importeCentavos, m.descripcion])).toEqual([
      ['EGRESO', -350000, 'Compra de bolsas'],
      ['INGRESO', 500000, 'Cambio del banco'],
    ]);
  });

  it('un egreso no puede sacar más efectivo del que debería haber', async () => {
    await abrir(100000);
    expect(await error('caja:registrar', { tipo: 'EGRESO', importeCentavos: 100001, descripcion: 'x' })).toBe(
      'EFECTIVO_INSUFICIENTE',
    );
    expect((await egreso(100000)).esperadoCentavos).toBe(0);
  });

  it('exige descripción e importe positivo', async () => {
    await abrir(0);
    expect(await error('caja:registrar', { tipo: 'INGRESO', importeCentavos: 100, descripcion: '  ' })).toBe('ENTRADA_INVALIDA');
    expect(await error('caja:registrar', { tipo: 'INGRESO', importeCentavos: 0, descripcion: 'x' })).toBe('ENTRADA_INVALIDA');
    expect(await error('caja:registrar', { tipo: 'VENTA_EFECTIVO', importeCentavos: 100, descripcion: 'x' })).toBe(
      'ENTRADA_INVALIDA',
    );
  });
});

describe('cierre con arqueo', () => {
  it('guarda contado, esperado y diferencia, y deja la caja cerrada', async () => {
    await abrir(1000000);
    await ingreso(200000);
    await como('EMPLOYEE');
    await egreso(50000);
    reloj = new Date('2026-12-14T23:00:00Z');
    const cerrada = await cerrar(1140000, 'Faltan 10 mil');
    expect(cerrada).toMatchObject({
      estado: 'CERRADA',
      cerradaPor: 'EMPLOYEE',
      esperadoCentavos: 1150000,
      contadoCentavos: 1140000,
      diferenciaCentavos: -10000,
      notaCierre: 'Faltan 10 mil',
      cerradaEn: '2026-12-14T23:00:00.000Z',
    });
    expect(await datos('caja:estado')).toEqual({ sesion: null });
  });

  it('una sesión abierta varios días no duplica operaciones', async () => {
    await abrir(500000);
    await ingreso(100000);
    reloj = new Date('2026-12-15T12:00:00Z');
    await ingreso(200000);
    reloj = new Date('2026-12-16T12:00:00Z');
    await egreso(50000);
    const cerrada = await cerrar(750000);
    expect(cerrada.esperadoCentavos).toBe(750000);
    expect(cerrada.diferenciaCentavos).toBe(0);
    expect(cerrada.totales.cantidadMovimientos).toBe(3);

    // La sesión siguiente empieza de cero: no hereda movimientos.
    const nueva = await abrir(750000);
    expect(nueva.totales.cantidadMovimientos).toBe(0);
    expect(nueva.esperadoCentavos).toBe(750000);
  });

  it('el registro del día muestra solo los movimientos de hoy', async () => {
    reloj = new Date('2026-12-14T12:00:00Z');
    await abrir(0);
    await ingreso(100000, 'Ayer');
    reloj = new Date('2026-12-15T15:00:00Z');
    await ingreso(200000, 'Hoy');
    const delDia = await datos<MovimientoRegistro[]>('caja:movimientosDelDia');
    expect(delDia.map((m) => [m.tipo, m.descripcion, m.importeCentavos])).toEqual([['INGRESO', 'Hoy', 200000]]);
  });
});

describe('historial de cierres (solo el propietario)', () => {
  beforeEach(async () => {
    for (let dia = 1; dia <= 25; dia++) {
      reloj = new Date(Date.UTC(2026, 10, dia, 12));
      await abrir(dia * 1000);
      await ingreso(500, `Ingreso del día ${dia}`);
      await cerrar(dia * 1000 + 500);
    }
  });

  it('pagina los cierres del más nuevo al más viejo', async () => {
    const primera = await datos<PaginaSesionesCaja>('caja:historial', { limite: 20 });
    expect(primera.sesiones).toHaveLength(20);
    expect(primera.hayMas).toBe(true);
    expect(primera.sesiones[0]).toMatchObject({ montoInicialCentavos: 25000, esperadoCentavos: 25500, diferenciaCentavos: 0 });
    const segunda = await datos<PaginaSesionesCaja>('caja:historial', { limite: 20, antesDe: primera.sesiones.at(-1)!.id });
    expect(segunda.sesiones).toHaveLength(5);
    expect(segunda.hayMas).toBe(false);
  });

  it('el empleado no ve el historial ni los movimientos de una sesión cerrada', async () => {
    const { sesiones } = await datos<PaginaSesionesCaja>('caja:historial', {});
    await como('EMPLOYEE');
    expect(await error('caja:historial', {})).toBe('NO_AUTORIZADO');
    expect(await error('caja:movimientos', { sesionId: sesiones[0]!.id })).toBe('NO_AUTORIZADO');
    // La sesión abierta sí.
    const abierta = await abrir(0);
    expect((await datos<PaginaMovimientosCaja>('caja:movimientos', { sesionId: abierta.id })).movimientos).toEqual([]);
  });
});

describe('garantías de la base de datos', () => {
  let sesionId: number;

  beforeEach(async () => {
    sesionId = (await abrir(100000)).id;
    await ingreso(5000);
  });

  it('no se modifican ni borran movimientos ni sesiones', () => {
    expect(() => db.prepare('UPDATE movimientos_caja SET importe_centavos = 1').run()).toThrow(/CAJA_INMUTABLE/);
    expect(() => db.prepare('DELETE FROM movimientos_caja').run()).toThrow(/CAJA_INMUTABLE/);
    expect(() => db.prepare('DELETE FROM sesiones_caja').run()).toThrow(/CAJA_INMUTABLE/);
    expect(() => db.prepare('UPDATE sesiones_caja SET monto_inicial_centavos = 1').run()).toThrow(/CAJA_INMUTABLE/);
  });

  it('no se puede cerrar con un esperado inventado ni abrir una segunda caja', () => {
    expect(() =>
      db
        .prepare(
          "UPDATE sesiones_caja SET estado = 'CERRADA', cerrada_en = 'x', cerrada_por = 'OWNER', contado_centavos = 0, esperado_centavos = 0, diferencia_centavos = 0, resumen = '{}' WHERE id = ?",
        )
        .run(sesionId),
    ).toThrow(/ESPERADO_INCORRECTO/);
    expect(() =>
      db
        .prepare("INSERT INTO sesiones_caja (estado, abierta_en, abierta_por, monto_inicial_centavos) VALUES ('ABIERTA', 'x', 'OWNER', 0)")
        .run(),
    ).toThrow(/UNIQUE/);
  });

  it('una sesión cerrada no recibe movimientos ni cambios', async () => {
    await cerrar(105000);
    const insertar = () =>
      db
        .prepare(
          "INSERT INTO movimientos_caja (sesion_id, tipo, importe_centavos, descripcion, rol, creado_en) VALUES (?, 'INGRESO', 100, 'x', 'OWNER', 'x')",
        )
        .run(sesionId);
    expect(insertar).toThrow(/CAJA_CERRADA/);
    expect(() => db.prepare('UPDATE sesiones_caja SET nota_cierre = ? WHERE id = ?').run('otra', sesionId)).toThrow(
      /CAJA_INMUTABLE/,
    );
  });
});

describe('esperado = monto inicial + movimientos', () => {
  it('se mantiene en 300 operaciones al azar con aperturas y cierres', async () => {
    let estado = 20261214;
    const azar = (maximo: number) => {
      estado = (estado * 1103515245 + 12345) % 2 ** 31;
      return estado % maximo;
    };
    let esperado: number | null = null;
    let rechazadas = 0;
    for (let paso = 0; paso < 300; paso++) {
      const importe = (azar(500) + 1) * 100;
      let resultado: Resultado<unknown>;
      switch (azar(6)) {
        case 0:
          resultado = await llamar('caja:abrir', { montoInicialCentavos: importe, nota: '' });
          if (resultado.ok) esperado = importe;
          break;
        case 1:
        case 2:
          resultado = await llamar('caja:registrar', { tipo: 'INGRESO', importeCentavos: importe, descripcion: 'i' });
          if (resultado.ok) esperado! += importe;
          break;
        case 3:
        case 4:
          resultado = await llamar('caja:registrar', { tipo: 'EGRESO', importeCentavos: importe, descripcion: 'e' });
          if (resultado.ok) esperado! -= importe;
          break;
        default:
          resultado = await llamar('caja:cerrar', { contadoCentavos: azar(2) === 0 ? (esperado ?? 0) : importe, nota: '' });
          if (resultado.ok) {
            expect((resultado.datos as SesionCaja).esperadoCentavos).toBe(esperado);
            esperado = null;
          }
      }
      if (!resultado.ok) {
        rechazadas++;
        expect(['CAJA_YA_ABIERTA', 'CAJA_CERRADA', 'EFECTIVO_INSUFICIENTE']).toContain(resultado.error.codigo);
      }
      const { sesion } = await datos<{ sesion: SesionCaja | null }>('caja:estado');
      expect(sesion?.esperadoCentavos ?? null).toBe(esperado);
      if (sesion) expect(sesion.esperadoCentavos).toBeGreaterThanOrEqual(0);
    }
    expect(rechazadas).toBeGreaterThan(10);
  });
});
