/**
 * Etapa 5: ventas.
 * Salida de la etapa: pruebas de doble clic, stock insuficiente y corte a mitad de transacción.
 * Además: precios congelados, totales calculados en el proceso principal, efectivo en la caja,
 * productos por kilo y permisos del empleado.
 */
import { spawn } from 'child_process';
import fs from 'fs';
import { createRequire } from 'module';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import type { NuevaVenta, PaginaVentas } from '../src/shared/contratos';
import type { Resultado } from '../src/shared/errores';
import type { MovimientoRegistro, MovimientoStock, Producto, ResumenDelDia, SesionCaja, Venta } from '../src/shared/modelos';
import { abrirBase, type Base } from '../src/main/db/conexion';
import { MIGRACIONES } from '../src/main/db/migraciones';
import { migrar } from '../src/main/db/migrador';
import { crearProcesador } from '../src/main/ipc/procesador';
import { crearManejadores } from '../src/main/modules';
import type { PasoVenta } from '../src/main/modules/ventas/servicio';
import { ServicioSistema } from '../src/main/modules/sistema/servicio';
import { Sesion } from '../src/main/sesion';
import { ENTORNO_PRUEBA, carpetaTemporal } from './ayudas';

const ORIGEN = { id: 1, url: 'app://kiosquito/index.html' };
const PROPIETARIO = 'mostrador-2026';
const EMPLEADO = 'caja7731';

let carpeta: ReturnType<typeof carpetaTemporal>;
let rutaBase: string;
let db: Base;
let procesar: ReturnType<typeof crearProcesador>;
let reloj: Date;
let falla: PasoVenta | null;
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

async function como(rol: 'OWNER' | 'EMPLOYEE'): Promise<void> {
  await datos('acceso:cerrarSesion');
  await datos('acceso:iniciarSesion', { rol, contrasena: rol === 'OWNER' ? PROPIETARIO : EMPLEADO });
}

function venta(
  items: [Producto, number][],
  total: number,
  extra: Partial<NuevaVenta> = {},
): NuevaVenta {
  return {
    claveIdempotencia: `venta-prueba-${++claves}`,
    items: items.map(([producto, cantidadMilesimas]) => ({ productoId: producto.id, cantidadMilesimas })),
    metodoPago: 'EFECTIVO',
    pagaConCentavos: null,
    totalEsperadoCentavos: total,
    ...extra,
  };
}

const stock = async (producto: Producto) =>
  (await datos<Producto[]>('productos:listar')).find((p) => p.id === producto.id)!.stockMilesimas;
const caja = async () => (await datos<{ sesion: SesionCaja | null }>('caja:estado')).sesion;
const contar = (tabla: string) => (db.prepare(`SELECT count(*) AS n FROM ${tabla}`).get() as { n: number }).n;

/** Foto de todo lo que una venta toca, para comprobar que una venta fallida no dejó nada. */
function foto() {
  return {
    ventas: contar('ventas'),
    items: contar('items_venta'),
    movimientosStock: contar('movimientos_stock'),
    movimientosCaja: contar('movimientos_caja'),
    stock: db.prepare('SELECT id, stock FROM productos ORDER BY id').all(),
  };
}

async function crearProducto(nombre: string, codigo: string, precio: number, stockInicial: number, kg = false) {
  return datos<Producto>('productos:crear', {
    nombre,
    codigo,
    descripcion: '',
    categoriaId: null,
    unidadVenta: kg ? 'KG' : 'UNIDAD',
    precioCentavos: precio,
    stockMinimoMilesimas: null,
    stockInicialMilesimas: stockInicial,
  });
}

beforeEach(async () => {
  carpeta = carpetaTemporal();
  rutaBase = path.join(carpeta.ruta, 'kiosquito.db');
  db = abrirBase(rutaBase);
  await migrar(db, MIGRACIONES);
  const sesion = new Sesion();
  reloj = new Date('2026-12-14T15:00:00Z');
  falla = null;
  procesar = crearProcesador({
    manejadores: crearManejadores(db, new ServicioSistema(db, { ...ENTORNO_PRUEBA, rutaBase }), sesion, {
      fecha: () => reloj,
      alTerminarPasoVenta: (paso) => {
        if (paso === falla) throw new Error(`Corte simulado después del paso ${paso}`);
      },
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
  alfajor = await crearProducto('Alfajor triple', '7790040123456', 150000, 10000);
  gaseosa = await crearProducto('Gaseosa 500 ml', '7790895000997', 180000, 24000);
  queso = await crearProducto('Queso cremoso', 'QUESO-01', 1250000, 2500, true);
  await datos('caja:abrir', { montoInicialCentavos: 1000000, nota: '' });
});

afterEach(() => {
  // Invariantes de todas las etapas: stock = suma de movimientos y esperado de caja = inicial + movimientos.
  for (const { id, stock: saldo } of db.prepare('SELECT id, stock FROM productos').all() as { id: number; stock: number }[]) {
    const { suma } = db.prepare('SELECT coalesce(sum(cantidad), 0) AS suma FROM movimientos_stock WHERE producto_id = ?').get(id) as {
      suma: number;
    };
    expect(saldo).toBe(suma);
  }
  // Cada venta: total = suma de sus ítems.
  for (const { id, total } of db.prepare('SELECT id, total_centavos AS total FROM ventas').all() as { id: number; total: number }[]) {
    const { suma } = db.prepare('SELECT sum(subtotal_centavos) AS suma FROM items_venta WHERE venta_id = ?').get(id) as { suma: number };
    expect(total).toBe(suma);
  }
  db.close();
  carpeta.borrar();
});

describe('venta básica', () => {
  it('registra la venta, congela precios, descuenta stock y suma el efectivo a la caja', async () => {
    const registrada = await datos<Venta>(
      'ventas:registrar',
      venta([[alfajor, 2000], [queso, 250]], 2 * 150000 + 312500, { pagaConCentavos: 700000 }),
    );
    expect(registrada).toMatchObject({
      numero: 1,
      estado: 'COMPLETADA',
      metodoPago: 'EFECTIVO',
      totalCentavos: 612500,
      pagaConCentavos: 700000,
      vueltoCentavos: 87500,
      detalle: 'Alfajor triple x2, Queso cremoso 0,25 kg',
      rol: 'OWNER',
    });
    expect(registrada.items.map((i) => [i.nombre, i.precioUnitarioCentavos, i.cantidadMilesimas, i.subtotalCentavos])).toEqual([
      ['Alfajor triple', 150000, 2000, 300000],
      ['Queso cremoso', 1250000, 250, 312500],
    ]);
    expect(await stock(alfajor)).toBe(8000);
    expect(await stock(queso)).toBe(2250);

    const historial = await datos<{ movimientos: MovimientoStock[] }>('stock:movimientos', { productoId: alfajor.id });
    expect(historial.movimientos[0]).toMatchObject({ tipo: 'VENTA', cantidadMilesimas: -2000, motivo: 'Venta #1' });

    const sesion = (await caja())!;
    expect(sesion.totales.ventasEfectivoCentavos).toBe(612500);
    expect(sesion.esperadoCentavos).toBe(1000000 + 612500);
  });

  it('tarjeta y transferencia no pasan por la caja y no guardan "paga con"', async () => {
    const conTarjeta = await datos<Venta>('ventas:registrar', venta([[gaseosa, 1000]], 180000, { metodoPago: 'TARJETA', pagaConCentavos: 999999 }));
    expect(conTarjeta).toMatchObject({ metodoPago: 'TARJETA', pagaConCentavos: null, vueltoCentavos: null });
    await datos('ventas:registrar', venta([[gaseosa, 1000]], 180000, { metodoPago: 'TRANSFERENCIA' }));
    expect((await caja())!.esperadoCentavos).toBe(1000000);
    expect(await datos<ResumenDelDia>('ventas:resumenDelDia')).toEqual({
      totalVendidoCentavos: 360000,
      cantidadVentas: 2,
      porMetodo: { EFECTIVO: 0, TRANSFERENCIA: 180000, TARJETA: 180000 },
    });
  });

  it('el precio de la venta no cambia aunque después se edite el producto', async () => {
    const registrada = await datos<Venta>('ventas:registrar', venta([[alfajor, 1000]], 150000));
    await datos('productos:actualizar', {
      id: alfajor.id,
      nombre: 'Alfajor triple NUEVO',
      codigo: alfajor.codigo,
      descripcion: '',
      categoriaId: null,
      unidadVenta: 'UNIDAD',
      precioCentavos: 990000,
      stockMinimoMilesimas: null,
      activo: true,
    });
    expect((await datos<Venta>('ventas:obtener', { id: registrada.id })).items[0]).toMatchObject({
      nombre: 'Alfajor triple',
      precioUnitarioCentavos: 150000,
    });
  });

  it('numera las ventas correlativamente y suma líneas repetidas del mismo producto', async () => {
    await datos('ventas:registrar', venta([[gaseosa, 1000]], 180000));
    const segunda = await datos<Venta>('ventas:registrar', venta([[alfajor, 1000], [alfajor, 2000]], 450000));
    expect(segunda.numero).toBe(2);
    expect(segunda.items).toHaveLength(1);
    expect(segunda.items[0]?.cantidadMilesimas).toBe(3000);
  });
});

describe('doble clic y reintentos (idempotencia)', () => {
  it('la misma venta enviada dos veces a la vez se registra una sola vez', async () => {
    const pedido = venta([[alfajor, 3000]], 450000);
    const [a, b] = await Promise.all([llamar('ventas:registrar', pedido), llamar('ventas:registrar', pedido)]);
    expect(a.ok && b.ok).toBe(true);
    expect((a as { datos: Venta }).datos.id).toBe((b as { datos: Venta }).datos.id);
    expect(contar('ventas')).toBe(1);
    expect(await stock(alfajor)).toBe(7000);
    expect((await caja())!.totales.ventasEfectivoCentavos).toBe(450000);
  });

  it('un reintento con la misma clave devuelve la venta original sin volver a validar ni descontar', async () => {
    const pedido = venta([[alfajor, 10000]], 1500000);
    const primera = await datos<Venta>('ventas:registrar', pedido);
    // Ya no hay stock: una venta nueva fallaría, pero el reintento devuelve la misma.
    const reintento = await datos<Venta>('ventas:registrar', pedido);
    expect(reintento.id).toBe(primera.id);
    expect(await stock(alfajor)).toBe(0);
    expect(contar('movimientos_stock')).toBe(3 + 1);
  });

  it('diez clics seguidos en "confirmar" dejan una sola venta', async () => {
    const pedido = venta([[gaseosa, 2000]], 360000);
    const resultados = await Promise.all(Array.from({ length: 10 }, () => llamar('ventas:registrar', pedido)));
    expect(resultados.every((r) => r.ok)).toBe(true);
    expect(new Set(resultados.map((r) => (r as { datos: Venta }).datos.id)).size).toBe(1);
    expect(await stock(gaseosa)).toBe(22000);
  });
});

describe('stock insuficiente y rechazos sin efectos', () => {
  it('si un producto no alcanza, no se registra nada de la venta', async () => {
    const antes = foto();
    expect(await error('ventas:registrar', venta([[gaseosa, 2000], [alfajor, 11000]], 360000 + 1650000))).toBe(
      'STOCK_INSUFICIENTE',
    );
    expect(foto()).toEqual(antes);
  });

  it('dos ventas que juntas superan el stock: la segunda se rechaza', async () => {
    const resultados = await Promise.all([
      llamar('ventas:registrar', venta([[alfajor, 6000]], 900000)),
      llamar('ventas:registrar', venta([[alfajor, 6000]], 900000)),
    ]);
    expect(resultados.filter((r) => r.ok)).toHaveLength(1);
    expect(resultados.find((r) => !r.ok)).toMatchObject({ error: { codigo: 'STOCK_INSUFICIENTE' } });
    expect(await stock(alfajor)).toBe(4000);
  });

  it('rechaza un total distinto del que calcula el servicio (precio cambiado)', async () => {
    const antes = foto();
    expect(await error('ventas:registrar', venta([[alfajor, 1000]], 100))).toBe('PRECIO_CAMBIADO');
    expect(foto()).toEqual(antes);
  });

  it('rechaza productos dados de baja, pausados, cantidades fraccionarias y pagos que no alcanzan', async () => {
    await datos('productos:actualizar', {
      id: gaseosa.id,
      nombre: gaseosa.nombre,
      codigo: gaseosa.codigo,
      descripcion: '',
      categoriaId: null,
      unidadVenta: 'UNIDAD',
      precioCentavos: gaseosa.precioCentavos,
      stockMinimoMilesimas: null,
      activo: false,
    });
    const antes = foto();
    expect(await error('ventas:registrar', venta([[gaseosa, 1000]], 180000))).toBe('PRODUCTO_NO_DISPONIBLE');
    expect(await error('ventas:registrar', venta([[alfajor, 1500]], 225000))).toBe('CANTIDAD_INVALIDA');
    expect(await error('ventas:registrar', venta([[alfajor, 1000]], 150000, { pagaConCentavos: 100000 }))).toBe(
      'PAGO_INSUFICIENTE',
    );
    expect(await error('ventas:registrar', venta([], 150000))).toBe('ENTRADA_INVALIDA');
    expect(foto()).toEqual(antes);
  });

  it('sin caja abierta no se vende (con ningún medio de pago)', async () => {
    await datos('caja:cerrar', { contadoCentavos: 1000000, nota: '' });
    expect(await error('ventas:registrar', venta([[alfajor, 1000]], 150000, { metodoPago: 'TARJETA' }))).toBe('CAJA_CERRADA');
  });
});

describe('corte a mitad de la transacción', () => {
  it.each<PasoVenta>(['venta', 'items', 'stock', 'caja'])(
    'un error después del paso «%s» revierte todo',
    async (paso) => {
      const antes = foto();
      falla = paso;
      expect(await error('ventas:registrar', venta([[alfajor, 2000], [queso, 500]], 300000 + 625000))).toBe('ERROR_INTERNO');
      expect(foto()).toEqual(antes);
      // Y la misma venta se puede reintentar después: la clave no quedó "usada".
      falla = null;
      claves--;
      const registrada = await datos<Venta>('ventas:registrar', venta([[alfajor, 2000], [queso, 500]], 925000));
      expect(registrada.numero).toBe(1);
    },
  );

  it('si la PC se apaga con la transacción a medio escribir, al reabrir no queda nada a medias', async () => {
    const antes = foto();
    db.close();

    // Un proceso aparte abre la base, empieza una venta y queda detenido dentro de la transacción,
    // con la venta, el ítem y el movimiento de stock ya escritos. Ahí se lo mata, como un corte de luz.
    const requerir = createRequire(import.meta.url);
    const guion = path.join(carpeta.ruta, 'corte.cjs');
    fs.writeFileSync(
      guion,
      `
      const Database = require(${JSON.stringify(requerir.resolve('better-sqlite3'))});
      const db = new Database(${JSON.stringify(rutaBase)});
      db.pragma('journal_mode = WAL');
      db.pragma('synchronous = FULL');
      db.pragma('foreign_keys = ON');
      db.exec('BEGIN IMMEDIATE');
      const sesion = db.prepare("SELECT id FROM sesiones_caja WHERE estado = 'ABIERTA'").get().id;
      const venta = db.prepare("INSERT INTO ventas (numero, clave_idempotencia, metodo_pago, total_centavos, sesion_caja_id, rol, creado_en) VALUES (1, 'corte-de-luz-1', 'EFECTIVO', 150000, ?, 'OWNER', 'x')").run(sesion).lastInsertRowid;
      db.prepare("INSERT INTO items_venta (venta_id, producto_id, codigo, nombre, unidad, precio_unitario_centavos, cantidad, subtotal_centavos) VALUES (?, ${alfajor.id}, 'c', 'n', 'UNIDAD', 150000, 1000, 150000)").run(venta);
      db.prepare("INSERT INTO movimientos_stock (producto_id, tipo, cantidad, stock_anterior, stock_resultante, venta_id, rol, creado_en) VALUES (${alfajor.id}, 'VENTA', -1000, 10000, 9000, ?, 'OWNER', 'x')").run(venta);
      process.stdout.write('dentro-de-la-transaccion\\n');
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 30000);
      `,
    );
    const hijo = spawn(process.execPath, [guion], {
      env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
      stdio: ['ignore', 'pipe', 'inherit'],
    });
    await new Promise<void>((resolver, rechazar) => {
      hijo.stdout.on('data', (dato: Buffer) => {
        if (dato.toString().includes('dentro-de-la-transaccion')) resolver();
      });
      hijo.on('exit', (codigo) => rechazar(new Error(`El proceso terminó antes de tiempo (${codigo})`)));
    });
    hijo.kill('SIGKILL');
    await new Promise((resolver) => hijo.on('close', resolver));

    db = abrirBase(rutaBase);
    expect((db.pragma('integrity_check') as { integrity_check: string }[])[0]?.integrity_check).toBe('ok');
    expect(foto()).toEqual(antes);
  });
});

describe('permisos e historial', () => {
  it('el empleado vende y ve las ventas de hoy, pero no las de días anteriores', async () => {
    reloj = new Date('2026-12-13T15:00:00Z');
    const ayer = await datos<Venta>('ventas:registrar', venta([[alfajor, 1000]], 150000));
    reloj = new Date('2026-12-14T15:00:00Z');
    await como('EMPLOYEE');
    const hoy = await datos<Venta>('ventas:registrar', venta([[gaseosa, 1000]], 180000));
    expect(hoy.rol).toBe('EMPLOYEE');

    const lista = await datos<PaginaVentas>('ventas:listar', {});
    expect(lista.ventas.map((v) => v.id)).toEqual([hoy.id]);
    expect(await error('ventas:obtener', { id: ayer.id })).toBe('NO_AUTORIZADO');

    await como('OWNER');
    expect((await datos<PaginaVentas>('ventas:listar', {})).ventas.map((v) => v.id)).toEqual([hoy.id, ayer.id]);
  });

  it('el registro del día combina ventas e ingresos y egresos de caja de hoy', async () => {
    await datos('caja:registrar', { tipo: 'EGRESO', importeCentavos: 50000, descripcion: 'Bolsas' });
    reloj = new Date('2026-12-14T15:05:00Z');
    await datos('ventas:registrar', venta([[alfajor, 2000]], 300000, { metodoPago: 'TARJETA' }));
    const registro = await datos<MovimientoRegistro[]>('registro:delDia');
    expect(registro.map((m) => [m.tipo, m.descripcion, m.importeCentavos])).toEqual([
      ['VENTA', 'Alfajor triple x2', 300000],
      ['EGRESO', 'Bolsas', 50000],
    ]);
    expect(registro[0]?.detalle).toBe('Venta #1 · Tarjeta');
  });

  it('la base no deja borrar ni modificar ventas, ni vender con la caja cerrada', async () => {
    const registrada = await datos<Venta>('ventas:registrar', venta([[alfajor, 1000]], 150000));
    expect(() => db.prepare('DELETE FROM ventas').run()).toThrow(/VENTA_INMUTABLE/);
    expect(() => db.prepare('UPDATE ventas SET total_centavos = 1').run()).toThrow(/VENTA_INMUTABLE/);
    expect(() => db.prepare('UPDATE items_venta SET precio_unitario_centavos = 1').run()).toThrow(/VENTA_INMUTABLE/);
    expect(() => db.prepare('DELETE FROM items_venta').run()).toThrow(/VENTA_INMUTABLE/);
    expect(() =>
      db
        .prepare(
          "INSERT INTO movimientos_stock (producto_id, tipo, cantidad, stock_anterior, stock_resultante, rol, creado_en) VALUES (?, 'VENTA', -1000, 9000, 8000, 'OWNER', 'x')",
        )
        .run(alfajor.id),
    ).toThrow(/MOVIMIENTO_SIN_VENTA/);
    await datos('caja:cerrar', { contadoCentavos: 0, nota: '' });
    expect(() =>
      db
        .prepare(
          "INSERT INTO ventas (numero, clave_idempotencia, metodo_pago, total_centavos, sesion_caja_id, rol, creado_en) VALUES (99, 'directa-123', 'TARJETA', 1, ?, 'OWNER', 'x')",
        )
        .run(registrada.sesionCajaId),
    ).toThrow(/CAJA_CERRADA/);
  });
});
