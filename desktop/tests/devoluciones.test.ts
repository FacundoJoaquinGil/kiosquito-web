/**
 * Etapa 6: cancelaciones y devoluciones.
 * Parciales y completas, límites de cantidad, efecto en stock y caja, reintegros por el
 * medio original e importes exactos aunque haya redondeos.
 */
import path from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import type { NuevaDevolucion, ResultadoDevolucion } from '../src/shared/contratos';
import { importeADevolver } from '../src/shared/devoluciones';
import type { Resultado } from '../src/shared/errores';
import type { MovimientoRegistro, MovimientoStock, Producto, ResumenDelDia, SesionCaja, Venta } from '../src/shared/modelos';
import { abrirBase, type Base } from '../src/main/db/conexion';
import { MIGRACIONES } from '../src/main/db/migraciones';
import { migrar } from '../src/main/db/migrador';
import { crearProcesador } from '../src/main/ipc/procesador';
import { crearManejadores } from '../src/main/modules';
import { ServicioSistema } from '../src/main/modules/sistema/servicio';
import { Sesion } from '../src/main/sesion';
import { ENTORNO_PRUEBA, carpetaTemporal } from './ayudas';

const ORIGEN = { id: 1, url: 'app://kiosquito/index.html' };

let carpeta: ReturnType<typeof carpetaTemporal>;
let db: Base;
let procesar: ReturnType<typeof crearProcesador>;
let reloj: Date;
let alfajor: Producto;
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

const clave = () => `devolucion-${++claves}`;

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
    claveIdempotencia: `venta-prueba-${++claves}`,
    items: items.map(([p, c]) => ({ productoId: p.id, cantidadMilesimas: c })),
    metodoPago,
    pagaConCentavos: null,
    totalEsperadoCentavos: total,
  });
}

function cancelar(venta: Venta, extra: Partial<NuevaDevolucion> = {}) {
  return { tipo: 'CANCELACION', claveIdempotencia: clave(), ventaId: venta.id, motivo: 'Error de cobro', reintegroEntregado: true, ...extra };
}

function devolver(venta: Venta, items: [number, number, boolean?][], extra: Partial<NuevaDevolucion> = {}) {
  return {
    tipo: 'DEVOLUCION',
    claveIdempotencia: clave(),
    ventaId: venta.id,
    items: items.map(([indice, cantidad, reponer]) => ({
      itemVentaId: venta.items[indice]!.id,
      cantidadMilesimas: cantidad,
      reponerStock: reponer ?? true,
    })),
    motivo: 'Producto fallado',
    reintegroEntregado: true,
    ...extra,
  };
}

const stock = async (producto: Producto) =>
  (await datos<Producto[]>('productos:listar')).find((p) => p.id === producto.id)!.stockMilesimas;
const caja = async () => (await datos<{ sesion: SesionCaja | null }>('caja:estado')).sesion!;
const contar = (tabla: string) => (db.prepare(`SELECT count(*) AS n FROM ${tabla}`).get() as { n: number }).n;
function foto() {
  return {
    devoluciones: contar('devoluciones'),
    items: contar('items_devolucion'),
    movimientosStock: contar('movimientos_stock'),
    movimientosCaja: contar('movimientos_caja'),
    estados: db.prepare('SELECT id, estado FROM ventas ORDER BY id').all(),
    devuelto: db.prepare('SELECT id, cantidad_devuelta FROM items_venta ORDER BY id').all(),
    stock: db.prepare('SELECT id, stock FROM productos ORDER BY id').all(),
  };
}

beforeEach(async () => {
  carpeta = carpetaTemporal();
  const rutaBase = path.join(carpeta.ruta, 'kiosquito.db');
  db = abrirBase(rutaBase);
  await migrar(db, MIGRACIONES);
  const sesion = new Sesion();
  reloj = new Date('2026-12-15T15:00:00Z');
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
  alfajor = await crearProducto('Alfajor triple', 150000, 10000);
  queso = await crearProducto('Queso cremoso', 1250000, 5000, true);
  await datos('caja:abrir', { montoInicialCentavos: 1000000, nota: '' });
});

afterEach(() => {
  // Stock = suma de movimientos; lo devuelto nunca supera lo vendido ni lo cobrado.
  for (const { id, stock: saldo } of db.prepare('SELECT id, stock FROM productos').all() as { id: number; stock: number }[]) {
    const { suma } = db.prepare('SELECT coalesce(sum(cantidad), 0) AS suma FROM movimientos_stock WHERE producto_id = ?').get(id) as {
      suma: number;
    };
    expect(saldo).toBe(suma);
  }
  const items = db
    .prepare(
      `SELECT iv.cantidad, iv.cantidad_devuelta, iv.subtotal_centavos,
              coalesce((SELECT sum(cantidad) FROM items_devolucion d WHERE d.item_venta_id = iv.id), 0) AS suma_cantidad,
              coalesce((SELECT sum(importe_centavos) FROM items_devolucion d WHERE d.item_venta_id = iv.id), 0) AS suma_importe
       FROM items_venta iv`,
    )
    .all() as { cantidad: number; cantidad_devuelta: number; subtotal_centavos: number; suma_cantidad: number; suma_importe: number }[];
  for (const item of items) {
    expect(item.cantidad_devuelta).toBe(item.suma_cantidad);
    expect(item.cantidad_devuelta).toBeLessThanOrEqual(item.cantidad);
    expect(item.suma_importe).toBeLessThanOrEqual(item.subtotal_centavos);
    if (item.cantidad_devuelta === item.cantidad) expect(item.suma_importe).toBe(item.subtotal_centavos);
  }
  db.close();
  carpeta.borrar();
});

describe('cancelación', () => {
  it('anula la venta en efectivo: todo vuelve al stock y el total sale de la caja', async () => {
    const venta = await vender([[alfajor, 2000], [queso, 250]]);
    const esperadoAntes = (await caja()).esperadoCentavos;
    const { venta: cancelada, devolucion } = await datos<ResultadoDevolucion>('devoluciones:registrar', cancelar(venta));

    expect(cancelada).toMatchObject({ estado: 'CANCELADA', totalNetoCentavos: 0 });
    expect(devolucion).toMatchObject({
      tipo: 'CANCELACION',
      importeCentavos: 612500,
      metodoPago: 'EFECTIVO',
      reintegroEntregado: true,
      motivo: 'Error de cobro',
    });
    expect(await stock(alfajor)).toBe(10000);
    expect(await stock(queso)).toBe(5000);
    const sesion = await caja();
    expect(sesion.esperadoCentavos).toBe(esperadoAntes - 612500);
    expect(sesion.totales.devolucionesCentavos).toBe(612500);

    const movimientos = await datos<{ movimientos: MovimientoStock[] }>('stock:movimientos', { productoId: alfajor.id });
    expect(movimientos.movimientos[0]).toMatchObject({ tipo: 'CANCELACION', cantidadMilesimas: 2000, motivo: 'Cancelación de la venta #1' });
  });

  it('no se cancela dos veces, ni una venta que ya tuvo devoluciones', async () => {
    const venta = await vender([[alfajor, 2000]]);
    await datos('devoluciones:registrar', cancelar(venta));
    expect(await error('devoluciones:registrar', cancelar(venta))).toBe('VENTA_NO_CANCELABLE');
    expect(await error('devoluciones:registrar', devolver(venta, [[0, 1000]]))).toBe('VENTA_NO_CANCELABLE');

    const otra = await vender([[alfajor, 2000]]);
    await datos('devoluciones:registrar', devolver(otra, [[0, 1000]]));
    expect(await error('devoluciones:registrar', cancelar(otra))).toBe('VENTA_NO_CANCELABLE');
  });

  it('con tarjeta, el reintegro queda pendiente hasta que se marca como entregado; la caja no cambia', async () => {
    const venta = await vender([[alfajor, 1000]], 'TARJETA');
    const esperadoAntes = (await caja()).esperadoCentavos;
    const { devolucion } = await datos<ResultadoDevolucion>('devoluciones:registrar', cancelar(venta, { reintegroEntregado: false }));
    expect(devolucion).toMatchObject({ metodoPago: 'TARJETA', reintegroEntregado: false, reintegroEntregadoEn: null });
    expect((await caja()).esperadoCentavos).toBe(esperadoAntes);

    reloj = new Date('2026-12-16T10:00:00Z');
    const actualizada = await datos<Venta>('devoluciones:marcarEntregado', { devolucionId: devolucion.id });
    expect(actualizada.devoluciones[0]).toMatchObject({ reintegroEntregado: true, reintegroEntregadoEn: '2026-12-16T10:00:00.000Z' });
    expect(await error('devoluciones:marcarEntregado', { devolucionId: devolucion.id })).toBe('YA_ENTREGADO');
  });
});

describe('devolución parcial y completa', () => {
  it('devuelve por partes, nunca más de lo vendido, y termina en devolución completa', async () => {
    const venta = await vender([[alfajor, 3000], [queso, 250]]);

    const primera = await datos<ResultadoDevolucion>('devoluciones:registrar', devolver(venta, [[0, 1000]]));
    expect(primera.venta).toMatchObject({ estado: 'DEVOLUCION_PARCIAL', totalNetoCentavos: 762500 - 150000 });
    expect(primera.devolucion.importeCentavos).toBe(150000);
    expect(primera.venta.items[0]).toMatchObject({ cantidadDevueltaMilesimas: 1000, importeDevueltoCentavos: 150000 });
    expect(await stock(alfajor)).toBe(8000);

    expect(await error('devoluciones:registrar', devolver(venta, [[0, 3000]]))).toBe('DEVOLUCION_EXCEDIDA');
    expect(await error('devoluciones:registrar', devolver(venta, [[0, 500]]))).toBe('CANTIDAD_INVALIDA');

    const segunda = await datos<ResultadoDevolucion>('devoluciones:registrar', devolver(venta, [[0, 2000], [1, 250]]));
    expect(segunda.venta).toMatchObject({ estado: 'DEVOLUCION_COMPLETA', totalNetoCentavos: 0 });
    expect(segunda.venta.devoluciones).toHaveLength(2);
    expect(await error('devoluciones:registrar', devolver(venta, [[1, 1]]))).toBe('DEVOLUCION_EXCEDIDA');
  });

  it('la mercadería que no vuelve al stock (vencida, rota) no genera movimiento', async () => {
    const venta = await vender([[alfajor, 2000]]);
    const movimientosAntes = contar('movimientos_stock');
    await datos('devoluciones:registrar', devolver(venta, [[0, 1000, false]]));
    expect(await stock(alfajor)).toBe(8000);
    expect(contar('movimientos_stock')).toBe(movimientosAntes);
    expect((await datos<Venta>('ventas:obtener', { id: venta.id })).devoluciones[0]?.items[0]?.reponeStock).toBe(false);
  });

  it('una línea de otra venta no se puede devolver', async () => {
    const una = await vender([[alfajor, 1000]]);
    const otra = await vender([[alfajor, 1000]]);
    const pedido = devolver(una, [[0, 1000]]);
    (pedido.items[0] as { itemVentaId: number }).itemVentaId = otra.items[0]!.id;
    expect(await error('devoluciones:registrar', pedido)).toBe('NO_ENCONTRADO');
  });
});

describe('importes exactos con redondeo', () => {
  it('lo reintegrado por partes suma exactamente lo cobrado', async () => {
    // $ 333,33 el kilo: cada tercio redondea, el último reintegra lo que falta.
    const raro = await crearProducto('Aceitunas sueltas', 33333, 5000, true);
    const venta = await vender([[raro, 1000]]);
    expect(venta.totalCentavos).toBe(33333);
    const importes: number[] = [];
    for (const gramos of [333, 333, 334]) {
      importes.push((await datos<ResultadoDevolucion>('devoluciones:registrar', devolver(venta, [[0, gramos]]))).devolucion.importeCentavos);
    }
    expect(importes).toEqual([11100, 11100, 11133]);
    expect(importes.reduce((a, b) => a + b, 0)).toBe(33333);
  });

  it.each([3, 17, 2026])('para cualquier forma de partir un ítem, la suma es el subtotal (semilla %i)', (semilla) => {
    let estado = semilla;
    const azar = (maximo: number) => {
      estado = (estado * 1103515245 + 12345) % 2 ** 31;
      return estado % maximo;
    };
    for (let caso = 0; caso < 200; caso++) {
      const precio = azar(10_000_000) + 1;
      const cantidad = azar(5000) + 1;
      const subtotal = Math.round((precio * cantidad) / 1000) || 1;
      const item = {
        id: 1,
        productoId: 1,
        codigo: 'X',
        nombre: 'X',
        unidad: 'KG' as const,
        precioUnitarioCentavos: precio,
        cantidadMilesimas: cantidad,
        subtotalCentavos: subtotal,
        cantidadDevueltaMilesimas: 0,
        importeDevueltoCentavos: 0,
      };
      let suma = 0;
      while (item.cantidadDevueltaMilesimas < item.cantidadMilesimas) {
        const resto = item.cantidadMilesimas - item.cantidadDevueltaMilesimas;
        const parte = Math.min(resto, azar(resto) + 1);
        const importe = importeADevolver(item, parte);
        expect(importe).toBeGreaterThanOrEqual(0);
        suma += importe;
        expect(suma).toBeLessThanOrEqual(subtotal);
        item.cantidadDevueltaMilesimas += parte;
        item.importeDevueltoCentavos += importe;
      }
      expect(suma).toBe(subtotal);
    }
  });
});

describe('caja, idempotencia y rechazos sin efectos', () => {
  it('en efectivo exige la caja abierta y que alcance el efectivo; si no, no queda nada', async () => {
    const venta = await vender([[alfajor, 2000]]);
    await datos('caja:registrar', { tipo: 'EGRESO', importeCentavos: 1250000, descripcion: 'Retiro' });
    const antes = foto();
    // La caja tiene $ 500: no alcanza para reintegrar $ 3.000. La falla ocurre en el último paso
    // de la transacción, con la devolución y el stock ya escritos: se revierte todo.
    expect(await error('devoluciones:registrar', cancelar(venta))).toBe('EFECTIVO_INSUFICIENTE');
    expect(foto()).toEqual(antes);

    await datos('caja:cerrar', { contadoCentavos: 50000, nota: '' });
    expect(await error('devoluciones:registrar', devolver(venta, [[0, 1000]]))).toBe('CAJA_CERRADA');
    expect(foto()).toEqual({ ...antes, estados: antes.estados });
  });

  it('la misma devolución enviada dos veces a la vez se registra una sola vez', async () => {
    const venta = await vender([[alfajor, 3000]]);
    const pedido = devolver(venta, [[0, 1000]]);
    const resultados = await Promise.all([llamar('devoluciones:registrar', pedido), llamar('devoluciones:registrar', pedido)]);
    expect(resultados.every((r) => r.ok)).toBe(true);
    expect(contar('devoluciones')).toBe(1);
    expect(await stock(alfajor)).toBe(8000);
  });
});

describe('resumen y registro del día', () => {
  it('lo vendido hoy es neto de cancelaciones y devoluciones de hoy, aunque la venta sea de ayer', async () => {
    reloj = new Date('2026-12-14T15:00:00Z');
    const ayer = await vender([[alfajor, 2000]], 'TRANSFERENCIA');
    reloj = new Date('2026-12-15T15:00:00Z');
    const hoy = await vender([[alfajor, 1000]]);
    await datos('devoluciones:registrar', cancelar(ayer));
    await datos('devoluciones:registrar', devolver(hoy, [[0, 1000]]));

    expect(await datos<ResumenDelDia>('ventas:resumenDelDia')).toEqual({
      totalVendidoCentavos: -300000,
      // La venta de hoy ocurrió (luego se devolvió); la cancelación es de una venta de ayer.
      cantidadVentas: 1,
      porMetodo: { EFECTIVO: 0, TRANSFERENCIA: -300000, TARJETA: 0 },
    });
    const registro = await datos<MovimientoRegistro[]>('registro:delDia');
    expect(registro.filter((m) => m.tipo === 'DEVOLUCION').map((m) => m.descripcion)).toEqual([
      'Devolución de la venta #2: Alfajor triple',
      'Cancelación de la venta #1',
    ]);
  });
});

describe('garantías de la base de datos', () => {
  it('no deja devolver de más, reintegrar de más, mezclar ventas ni modificar devoluciones', async () => {
    const venta = await vender([[alfajor, 2000]]);
    const otra = await vender([[alfajor, 1000]]);
    const { devolucion } = await datos<ResultadoDevolucion>('devoluciones:registrar', devolver(venta, [[0, 1000]], { reintegroEntregado: false }));
    const insertar = (itemVentaId: number, cantidad: number, importe: number) =>
      db
        .prepare('INSERT INTO items_devolucion (devolucion_id, item_venta_id, cantidad, importe_centavos, repone_stock) VALUES (?, ?, ?, ?, 0)')
        .run(devolucion.id, itemVentaId, cantidad, importe);
    expect(() => insertar(venta.items[0]!.id, 5000, 0)).toThrow(/UNIQUE|CHECK/);
    expect(() => insertar(otra.items[0]!.id, 1000, 0)).toThrow(/ITEM_DE_OTRA_VENTA/);
    expect(() => db.prepare('UPDATE devoluciones SET importe_centavos = 1').run()).toThrow(/DEVOLUCION_INMUTABLE/);
    expect(() => db.prepare('DELETE FROM devoluciones').run()).toThrow(/DEVOLUCION_INMUTABLE/);
    expect(() => db.prepare('DELETE FROM items_devolucion').run()).toThrow(/DEVOLUCION_INMUTABLE/);
    expect(() => db.prepare('UPDATE items_venta SET cantidad_devuelta = 0').run()).toThrow(/VENTA_INMUTABLE/);
  });

  it('el importe reintegrado de un ítem nunca supera su subtotal', async () => {
    const venta = await vender([[alfajor, 2000]]);
    const id = Number(
      db
        .prepare(
          "INSERT INTO devoluciones (venta_id, tipo, clave_idempotencia, motivo, importe_centavos, metodo_pago, reintegro_entregado, reintegro_entregado_en, sesion_caja_id, rol, creado_en) VALUES (?, 'DEVOLUCION', 'directa-12345', 'x', 1, 'EFECTIVO', 1, 'x', ?, 'OWNER', 'x')",
        )
        .run(venta.id, venta.sesionCajaId).lastInsertRowid,
    );
    expect(() =>
      db
        .prepare('INSERT INTO items_devolucion (devolucion_id, item_venta_id, cantidad, importe_centavos, repone_stock) VALUES (?, ?, 1000, 300001, 0)')
        .run(id, venta.items[0]!.id),
    ).toThrow(/IMPORTE_DEVUELTO_EXCEDIDO/);
  });
});

describe('empleado: solo ventas de la caja abierta (matriz modificada el 15/12/2026)', () => {
  async function como(rol: 'OWNER' | 'EMPLOYEE') {
    await datos('acceso:cerrarSesion');
    await datos('acceso:iniciarSesion', { rol, contrasena: rol === 'OWNER' ? 'mostrador-2026' : 'caja7731' });
  }

  it('cancela y devuelve ventas de la caja abierta, y queda registrado que lo hizo el empleado', async () => {
    const unaVenta = await vender([[alfajor, 2000]]);
    const otraVenta = await vender([[alfajor, 1000]], 'TARJETA');
    await como('EMPLOYEE');
    const { devolucion } = await datos<ResultadoDevolucion>('devoluciones:registrar', devolver(unaVenta, [[0, 1000]]));
    expect(devolucion.rol).toBe('EMPLOYEE');
    const cancelada = await datos<ResultadoDevolucion>('devoluciones:registrar', cancelar(otraVenta, { reintegroEntregado: false }));
    expect(cancelada.venta.estado).toBe('CANCELADA');
    await datos('devoluciones:marcarEntregado', { devolucionId: cancelada.devolucion.id });

    // En la caja, lo devuelto en efectivo por el empleado se ve aparte.
    const sesion = await caja();
    expect(sesion.totales).toMatchObject({ devolucionesCentavos: 150000, devolucionesEmpleadoCentavos: 150000 });

    // El propietario lo revisa en el listado de devoluciones del empleado.
    await como('OWNER');
    const lista = await datos<{ devoluciones: { numeroVenta: number; rol: string }[] }>('devoluciones:listar', { rol: 'EMPLOYEE' });
    expect(lista.devoluciones.map((d) => d.numeroVenta)).toEqual([2, 1]);
  });

  it('no puede tocar ventas de una caja anterior, ni llamando a la app directamente', async () => {
    const vieja = await vender([[alfajor, 2000]], 'TARJETA');
    const pendiente = await datos<ResultadoDevolucion>('devoluciones:registrar', devolver(vieja, [[0, 1000]], { reintegroEntregado: false }));
    await datos('caja:cerrar', { contadoCentavos: 1000000, nota: '' });
    await como('EMPLOYEE');
    const antes = foto();

    // Con la caja cerrada.
    expect(await error('devoluciones:registrar', cancelar(vieja))).toBe('NO_AUTORIZADO');
    expect(await error('devoluciones:registrar', devolver(vieja, [[0, 1000]]))).toBe('NO_AUTORIZADO');
    // Con otra caja abierta.
    await datos('caja:abrir', { montoInicialCentavos: 500000, nota: '' });
    const antesConCaja = foto();
    expect(await error('devoluciones:registrar', devolver(vieja, [[0, 1000]]))).toBe('NO_AUTORIZADO');
    expect(await error('devoluciones:marcarEntregado', { devolucionId: pendiente.devolucion.id })).toBe('NO_AUTORIZADO');
    expect(await error('devoluciones:listar', {})).toBe('NO_AUTORIZADO');
    expect(foto()).toEqual(antesConCaja);
    expect(antes.devoluciones).toBe(antesConCaja.devoluciones);

    // El propietario sí puede.
    await como('OWNER');
    expect((await datos<ResultadoDevolucion>('devoluciones:registrar', devolver(vieja, [[0, 1000]]))).venta.estado).toBe('DEVOLUCION_COMPLETA');
  });
});
