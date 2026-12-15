/**
 * Etapa 7: estadísticas básicas.
 * Las cifras salen de las ventas, devoluciones y cierres guardados, y son consistentes entre sí:
 * neto = bruto − devuelto, en total, por medio de pago y por día.
 */
import path from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import type { Resultado } from '../src/shared/errores';
import type { EstadisticasPeriodo, Producto, Venta } from '../src/shared/modelos';
import { abrirBase, type Base } from '../src/main/db/conexion';
import { MIGRACIONES } from '../src/main/db/migraciones';
import { migrar } from '../src/main/db/migrador';
import { crearProcesador } from '../src/main/ipc/procesador';
import { crearManejadores } from '../src/main/modules';
import { diaLocal } from '../src/main/modules/reportes/servicio';
import { ServicioSistema } from '../src/main/modules/sistema/servicio';
import { Sesion } from '../src/main/sesion';
import { ENTORNO_PRUEBA, carpetaTemporal } from './ayudas';

const ORIGEN = { id: 1, url: 'app://kiosquito/index.html' };

let carpeta: ReturnType<typeof carpetaTemporal>;
let db: Base;
let procesar: ReturnType<typeof crearProcesador>;
let reloj: Date;
let alfajor: Producto;
let gaseosa: Producto;
let queso: Producto;
let claves = 0;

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

/** Fija el reloj a un día y hora local (las estadísticas agrupan por día local de la PC). */
function a(dia: string, hora = 12) {
  const [anio, mes, d] = dia.split('-').map(Number) as [number, number, number];
  reloj = new Date(anio, mes - 1, d, hora);
}

async function crearProducto(nombre: string, precio: number, stock: number, kg = false) {
  return datos<Producto>('productos:crear', {
    nombre,
    codigo: '',
    descripcion: '',
    categoriaId: null,
    unidadVenta: kg ? 'KG' : 'UNIDAD',
    precioCentavos: precio,
    stockMinimoMilesimas: null,
    stockInicialMilesimas: stock,
  });
}

async function vender(items: [Producto, number][], metodoPago: 'EFECTIVO' | 'TARJETA' | 'TRANSFERENCIA' = 'EFECTIVO') {
  const total = items.reduce((suma, [p, c]) => suma + Math.round((p.precioCentavos * c) / 1000), 0);
  return datos<Venta>('ventas:registrar', {
    claveIdempotencia: `venta-reporte-${++claves}`,
    items: items.map(([p, c]) => ({ productoId: p.id, cantidadMilesimas: c })),
    metodoPago,
    pagaConCentavos: null,
    totalEsperadoCentavos: total,
  });
}

const periodo = (desde: string, hasta: string) => datos<EstadisticasPeriodo>('reportes:periodo', { desde, hasta });

beforeEach(async () => {
  carpeta = carpetaTemporal();
  const rutaBase = path.join(carpeta.ruta, 'kiosquito.db');
  db = abrirBase(rutaBase);
  await migrar(db, MIGRACIONES);
  const sesion = new Sesion();
  a('2026-12-01');
  procesar = crearProcesador({
    manejadores: crearManejadores(db, new ServicioSistema(db, { ...ENTORNO_PRUEBA, rutaBase }), sesion, { fecha: () => reloj }),
    rolActual: () => sesion.rol(),
    remitenteValido: (r) => r.id === ORIGEN.id,
    registrarError: () => undefined,
  });
  await datos('comercio:configurar', {
    comercio: { nombre: 'Kiosco', propietario: 'Ana', cuit: '', direccion: '', telefono: '' },
    contrasenaPropietario: 'mostrador-2026',
    contrasenaEmpleado: 'caja7731',
  });
  alfajor = await crearProducto('Alfajor triple', 150000, 100000);
  gaseosa = await crearProducto('Gaseosa 500 ml', 180000, 100000);
  queso = await crearProducto('Queso cremoso', 1250000, 20000, true);
});

afterEach(() => {
  db.close();
  carpeta.borrar();
});

describe('estadísticas de un período', () => {
  beforeEach(async () => {
    // Día 1: abre caja, dos ventas, cierra con faltante de $ 100.
    a('2026-12-01', 9);
    await datos('caja:abrir', { montoInicialCentavos: 0, nota: '' });
    a('2026-12-01', 10);
    await vender([[alfajor, 2000], [queso, 500]]); // 300.000 + 625.000 = 925.000 efectivo
    a('2026-12-01', 11);
    await vender([[gaseosa, 1000]], 'TARJETA'); // 180.000
    a('2026-12-01', 20);
    await datos('caja:cerrar', { contadoCentavos: 925000 - 10000, nota: '' });

    // Día 2: otra caja, una venta y la cancelación de la venta con tarjeta del día 1.
    a('2026-12-02', 9);
    await datos('caja:abrir', { montoInicialCentavos: 0, nota: '' });
    a('2026-12-02', 10);
    const venta3 = await vender([[alfajor, 3000]], 'TRANSFERENCIA'); // 450.000
    await datos('devoluciones:registrar', {
      tipo: 'CANCELACION',
      claveIdempotencia: 'cancelar-venta-2',
      ventaId: 2,
      motivo: 'Error',
      reintegroEntregado: true,
    });
    // Devolución de 1 alfajor de la venta 3, hecha por el empleado (venta de su caja abierta).
    await datos('acceso:cerrarSesion');
    await datos('acceso:iniciarSesion', { rol: 'EMPLOYEE', contrasena: 'caja7731' });
    await datos('devoluciones:registrar', {
      tipo: 'DEVOLUCION',
      claveIdempotencia: 'devolver-alfajor',
      ventaId: venta3.id,
      items: [{ itemVentaId: venta3.items[0]!.id, cantidadMilesimas: 1000, reponerStock: true }],
      motivo: 'Fallado',
      reintegroEntregado: true,
    });
    await datos('acceso:cerrarSesion');
    await datos('acceso:iniciarSesion', { rol: 'OWNER', contrasena: 'mostrador-2026' });
  });

  it('suma ventas, devoluciones, medios de pago, días, más vendidos y cierres', async () => {
    const e = await periodo('2026-12-01', '2026-12-03');
    expect(e).toMatchObject({
      brutoCentavos: 925000 + 180000 + 450000,
      devueltoCentavos: 180000 + 150000,
      netoCentavos: 925000 + 450000 - 150000,
      cantidadVentas: 2,
      cantidadCanceladas: 1,
      cantidadDevoluciones: 2,
      ticketPromedioCentavos: Math.round((925000 + 450000 - 150000) / 2),
      devolucionesEmpleadoCentavos: 150000,
      caja: { cierres: 1, diferenciaCentavos: -10000, faltantesCentavos: 10000, sobrantesCentavos: 0 },
    });
    expect(e.porMetodo).toEqual({
      EFECTIVO: { brutoCentavos: 925000, devueltoCentavos: 0, netoCentavos: 925000 },
      TRANSFERENCIA: { brutoCentavos: 450000, devueltoCentavos: 150000, netoCentavos: 300000 },
      TARJETA: { brutoCentavos: 180000, devueltoCentavos: 180000, netoCentavos: 0 },
    });
    // La venta con tarjeta cuenta el día 1 y su cancelación, el día 2.
    expect(e.porDia).toEqual([
      { fecha: '2026-12-01', cantidadVentas: 1, netoCentavos: 925000 + 180000 },
      { fecha: '2026-12-02', cantidadVentas: 1, netoCentavos: 450000 - 180000 - 150000 },
      { fecha: '2026-12-03', cantidadVentas: 0, netoCentavos: 0 },
    ]);
    // Más vendidos: neto de lo devuelto de esas ventas; la gaseosa cancelada no figura.
    expect(e.masVendidos.map((p) => [p.nombre, p.cantidadMilesimas, p.importeCentavos])).toEqual([
      ['Queso cremoso', 500, 625000],
      ['Alfajor triple', 4000, 600000],
    ]);
  });

  it('las cifras son consistentes entre sí', async () => {
    const e = await periodo('2026-12-01', '2026-12-02');
    expect(e.netoCentavos).toBe(e.brutoCentavos - e.devueltoCentavos);
    expect(Object.values(e.porMetodo).reduce((s, m) => s + m.netoCentavos, 0)).toBe(e.netoCentavos);
    expect(e.porDia.reduce((s, d) => s + d.netoCentavos, 0)).toBe(e.netoCentavos);
    expect(e.porDia.reduce((s, d) => s + d.cantidadVentas, 0)).toBe(e.cantidadVentas);
  });

  it('la cancelación se descuenta el día que ocurre: el dinero del día anterior no cambia', async () => {
    const dia1 = await periodo('2026-12-01', '2026-12-01');
    expect(dia1).toMatchObject({ netoCentavos: 925000 + 180000, devueltoCentavos: 0, cantidadVentas: 1, cantidadCanceladas: 1 });
    const dia2 = await periodo('2026-12-02', '2026-12-02');
    expect(dia2).toMatchObject({ brutoCentavos: 450000, devueltoCentavos: 330000, netoCentavos: 120000 });
  });

  it('un período sin movimientos da todo en cero', async () => {
    const vacio = await periodo('2026-11-01', '2026-11-30');
    expect(vacio).toMatchObject({ brutoCentavos: 0, netoCentavos: 0, cantidadVentas: 0, ticketPromedioCentavos: 0, masVendidos: [] });
    expect(vacio.porDia).toHaveLength(30);
  });
});

describe('validación y permisos', () => {
  it('rechaza fechas inválidas, períodos al revés o de más de un año', async () => {
    expect(await error('reportes:periodo', { desde: '2026-02-30', hasta: '2026-03-01' })).toBe('ENTRADA_INVALIDA');
    expect(await error('reportes:periodo', { desde: '2026-12-10', hasta: '2026-12-01' })).toBe('ENTRADA_INVALIDA');
    expect(await error('reportes:periodo', { desde: '2025-01-01', hasta: '2026-12-31' })).toBe('ENTRADA_INVALIDA');
    expect(await error('reportes:periodo', { desde: '1/12/2026', hasta: '2026-12-01' })).toBe('ENTRADA_INVALIDA');
    expect((await periodo('2025-12-16', '2026-12-15')).porDia).toHaveLength(365);
  });

  it('el empleado no ve estadísticas', async () => {
    await datos('acceso:cerrarSesion');
    await datos('acceso:iniciarSesion', { rol: 'EMPLOYEE', contrasena: 'caja7731' });
    expect(await error('reportes:periodo', { desde: '2026-12-01', hasta: '2026-12-01' })).toBe('NO_AUTORIZADO');
  });

  it('agrupa por el día local de la PC', () => {
    expect(diaLocal(new Date(2026, 11, 1, 0, 5).toISOString())).toBe('2026-12-01');
    expect(diaLocal(new Date(2026, 11, 1, 23, 55).toISOString())).toBe('2026-12-01');
  });
});
