/**
 * Etapa 3: productos, categorías y movimientos de stock.
 * Salida de la etapa: el stock de cada producto es siempre la suma de sus movimientos,
 * lo garantiza la base aunque un servicio se equivoque, y el historial no se puede alterar.
 */
import path from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import type { Ajuste, NuevoProducto, PaginaMovimientos } from '../src/shared/contratos';
import type { Categoria, MovimientoStock, Producto } from '../src/shared/modelos';
import type { Resultado } from '../src/shared/errores';
import {
  cantidadEditable,
  importeEditable,
  parsearCantidad,
  parsearImporte,
} from '../src/shared/dinero';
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

function nuevo(parcial: Partial<NuevoProducto> = {}): NuevoProducto {
  return {
    nombre: 'Alfajor triple',
    codigo: '',
    descripcion: '',
    categoriaId: null,
    unidadVenta: 'UNIDAD',
    precioCentavos: 150000,
    stockMinimoMilesimas: null,
    stockInicialMilesimas: 0,
    ...parcial,
  };
}

const crear = (parcial: Partial<NuevoProducto> = {}) => datos<Producto>('productos:crear', nuevo(parcial));

function edicion(producto: Producto, cambios: Record<string, unknown> = {}) {
  return {
    id: producto.id,
    nombre: producto.nombre,
    codigo: producto.codigo,
    descripcion: producto.descripcion ?? '',
    categoriaId: producto.categoriaId,
    unidadVenta: producto.unidadVenta,
    precioCentavos: producto.precioCentavos,
    stockMinimoMilesimas: producto.stockMinimoMilesimas,
    activo: producto.activo,
    ...cambios,
  };
}

async function movimientos(productoId: number): Promise<MovimientoStock[]> {
  return (await datos<PaginaMovimientos>('stock:movimientos', { productoId, limite: 100 })).movimientos;
}

/** El invariante de la etapa, leído directo de la base. */
function verificarInvariante(): void {
  const productos = db.prepare('SELECT id, stock FROM productos').all() as { id: number; stock: number }[];
  for (const { id, stock } of productos) {
    const filas = db
      .prepare('SELECT cantidad, stock_anterior, stock_resultante FROM movimientos_stock WHERE producto_id = ? ORDER BY id')
      .all(id) as { cantidad: number; stock_anterior: number; stock_resultante: number }[];
    let saldo = 0;
    for (const fila of filas) {
      expect(fila.stock_anterior).toBe(saldo);
      saldo += fila.cantidad;
      expect(fila.stock_resultante).toBe(saldo);
      expect(saldo).toBeGreaterThanOrEqual(0);
    }
    expect(stock).toBe(saldo);
  }
}

beforeEach(async () => {
  carpeta = carpetaTemporal();
  const rutaBase = path.join(carpeta.ruta, 'kiosquito.db');
  db = abrirBase(rutaBase);
  await migrar(db, MIGRACIONES);
  const sesion = new Sesion();
  procesar = crearProcesador({
    manejadores: crearManejadores(db, new ServicioSistema(db, { ...ENTORNO_PRUEBA, rutaBase }), sesion),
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

describe('dinero y cantidades escritas a mano', () => {
  it('lee importes como se escriben en Argentina', () => {
    expect(parsearImporte('1800')).toBe(180000);
    expect(parsearImporte('$ 1.800,50')).toBe(180050);
    expect(parsearImporte('1800,5')).toBe(180050);
    expect(parsearImporte('12.5')).toBe(1250);
    expect(parsearImporte('1.234')).toBe(123400);
    expect(parsearImporte('1.234.567,89')).toBe(123456789);
    for (const malo of ['', 'abc', '-5', '1,234', '1,2,3', '12.345,678']) expect(parsearImporte(malo)).toBeNull();
  });

  it('lee cantidades según la unidad', () => {
    expect(parsearCantidad('12', 'UNIDAD')).toBe(12000);
    expect(parsearCantidad('1,5', 'UNIDAD')).toBeNull();
    expect(parsearCantidad('2,5', 'KG')).toBe(2500);
    expect(parsearCantidad('0,250', 'KG')).toBe(250);
    expect(parsearCantidad('0,2505', 'KG')).toBeNull();
  });

  it('vuelve a escribir los valores para editarlos', () => {
    expect(importeEditable(180050)).toBe('1800,50');
    expect(importeEditable(180000)).toBe('1800');
    expect(cantidadEditable(2500, 'KG')).toBe('2,5');
    expect(cantidadEditable(250, 'KG')).toBe('0,25');
    expect(cantidadEditable(12000, 'UNIDAD')).toBe('12');
  });
});

describe('categorías', () => {
  it('crea, no repite nombres (sin importar mayúsculas), renombra y elimina solo si no se usa', async () => {
    const bebidas = await datos<Categoria>('categorias:crear', { nombre: 'Bebidas' });
    expect(await error('categorias:crear', { nombre: 'BEBIDAS' })).toBe('NOMBRE_DUPLICADO');
    const golosinas = await datos<Categoria>('categorias:crear', { nombre: 'Golosinas' });
    expect(await error('categorias:renombrar', { id: golosinas.id, nombre: 'bebidas' })).toBe('NOMBRE_DUPLICADO');
    expect(await datos<Categoria>('categorias:renombrar', { id: bebidas.id, nombre: 'Gaseosas' })).toMatchObject({
      nombre: 'Gaseosas',
    });

    await crear({ categoriaId: bebidas.id });
    expect(await datos<Categoria[]>('categorias:listar')).toEqual([
      { id: bebidas.id, nombre: 'Gaseosas', productos: 1 },
      { id: golosinas.id, nombre: 'Golosinas', productos: 0 },
    ]);
    expect(await error('categorias:eliminar', { id: bebidas.id })).toBe('CATEGORIA_EN_USO');
    await datos('categorias:eliminar', { id: golosinas.id });
    expect(await error('categorias:eliminar', { id: golosinas.id })).toBe('NO_ENCONTRADO');
  });
});

describe('alta y edición de productos', () => {
  it('genera un código interno si no se escribe uno y registra el stock inicial como ingreso', async () => {
    const producto = await crear({ stockInicialMilesimas: 24000 });
    expect(producto).toMatchObject({ codigo: 'P-0001', stockMilesimas: 24000, activo: true, eliminado: false });
    expect(await movimientos(producto.id)).toMatchObject([
      { tipo: 'INGRESO', cantidadMilesimas: 24000, stockAnteriorMilesimas: 0, motivo: 'Stock inicial', rol: 'OWNER' },
    ]);
    const segundo = await crear({ nombre: 'Chicles' });
    expect(segundo.codigo).toBe('P-0002');
    expect(await movimientos(segundo.id)).toEqual([]);
  });

  it('rechaza códigos repetidos, aunque cambien las mayúsculas', async () => {
    await crear({ codigo: 'ALF-01' });
    expect(await error('productos:crear', nuevo({ codigo: 'alf-01' }))).toBe('CODIGO_DUPLICADO');
    expect(await error('productos:crear', nuevo({ codigo: 'con espacio' }))).toBe('ENTRADA_INVALIDA');
  });

  it('por unidad solo acepta cantidades enteras; por kilo, hasta el gramo', async () => {
    expect(await error('productos:crear', nuevo({ stockInicialMilesimas: 1500 }))).toBe('CANTIDAD_INVALIDA');
    expect(await error('productos:crear', nuevo({ stockMinimoMilesimas: 500 }))).toBe('CANTIDAD_INVALIDA');
    const queso = await crear({ nombre: 'Queso cremoso', unidadVenta: 'KG', stockInicialMilesimas: 2750 });
    expect(queso.stockMilesimas).toBe(2750);
  });

  it('valida precio, nombre y categoría', async () => {
    expect(await error('productos:crear', nuevo({ precioCentavos: 0 }))).toBe('ENTRADA_INVALIDA');
    expect(await error('productos:crear', nuevo({ nombre: '  ' }))).toBe('ENTRADA_INVALIDA');
    expect(await error('productos:crear', nuevo({ categoriaId: 99 }))).toBe('NO_ENCONTRADO');
  });

  it('edita datos y precio, pero el stock solo cambia con movimientos', async () => {
    const producto = await crear({ stockInicialMilesimas: 10000 });
    const editado = await datos<Producto>(
      'productos:actualizar',
      edicion(producto, { nombre: 'Alfajor triple negro', precioCentavos: 170000, stockMilesimas: 999000, activo: false }),
    );
    expect(editado).toMatchObject({ nombre: 'Alfajor triple negro', precioCentavos: 170000, stockMilesimas: 10000, activo: false });
  });

  it('no cambia entre unidad y kilo si el producto tiene movimientos', async () => {
    const sinHistorial = await crear();
    expect((await datos<Producto>('productos:actualizar', edicion(sinHistorial, { unidadVenta: 'KG' }))).unidadVenta).toBe('KG');
    const conHistorial = await crear({ nombre: 'Gaseosa', stockInicialMilesimas: 3000 });
    expect(await error('productos:actualizar', edicion(conHistorial, { unidadVenta: 'KG' }))).toBe('UNIDAD_CON_HISTORIAL');
  });
});

describe('baja controlada', () => {
  it('sin movimientos se elimina; con movimientos se da de baja y conserva el historial', async () => {
    const nuevoSinUso = await crear();
    expect(await datos('productos:eliminar', { id: nuevoSinUso.id })).toEqual({ resultado: 'ELIMINADO' });

    const usado = await crear({ nombre: 'Gaseosa', codigo: '779001', stockInicialMilesimas: 6000 });
    expect(await datos('productos:eliminar', { id: usado.id })).toEqual({ resultado: 'DADO_DE_BAJA' });
    const lista = await datos<Producto[]>('productos:listar');
    expect(lista).toHaveLength(1);
    expect(lista[0]).toMatchObject({ id: usado.id, eliminado: true, stockMilesimas: 6000 });
    expect(await movimientos(usado.id)).toHaveLength(1);

    // Dado de baja: no se mueve su stock, no se edita y su código sigue reservado.
    expect(await error('stock:ingresar', { productoId: usado.id, cantidadMilesimas: 1000, nota: '' })).toBe('PRODUCTO_ELIMINADO');
    expect(await error('productos:actualizar', edicion(usado))).toBe('PRODUCTO_ELIMINADO');
    expect(await error('productos:crear', nuevo({ codigo: '779001' }))).toBe('CODIGO_DUPLICADO');

    expect(await datos<Producto>('productos:restaurar', { id: usado.id })).toMatchObject({ eliminado: false });
    await datos('stock:ingresar', { productoId: usado.id, cantidadMilesimas: 1000, nota: '' });
  });
});

describe('movimientos de stock', () => {
  let producto: Producto;

  beforeEach(async () => {
    producto = await crear({ stockInicialMilesimas: 10000 });
  });

  it('el empleado ingresa mercadería y queda registrado quién lo hizo', async () => {
    await como('EMPLOYEE');
    const actualizado = await datos<Producto>('stock:ingresar', {
      productoId: producto.id,
      cantidadMilesimas: 12000,
      nota: 'Remito 0001-123',
    });
    expect(actualizado.stockMilesimas).toBe(22000);
    expect((await movimientos(producto.id))[0]).toMatchObject({
      tipo: 'INGRESO',
      cantidadMilesimas: 12000,
      stockAnteriorMilesimas: 10000,
      stockResultanteMilesimas: 22000,
      motivo: 'Remito 0001-123',
      rol: 'EMPLOYEE',
    });
    expect(await error('stock:ajustar', { modo: 'CONTEO', productoId: producto.id, stockRealMilesimas: 0, nota: '' })).toBe(
      'NO_AUTORIZADO',
    );
  });

  it('un ingreso por unidad no acepta fracciones', async () => {
    expect(await error('stock:ingresar', { productoId: producto.id, cantidadMilesimas: 500, nota: '' })).toBe(
      'CANTIDAD_INVALIDA',
    );
  });

  it('ajuste por conteo: el stock pasa a ser el contado', async () => {
    const ajuste: Ajuste = { modo: 'CONTEO', productoId: producto.id, stockRealMilesimas: 7000, nota: 'Inventario mensual' };
    expect((await datos<Producto>('stock:ajustar', ajuste)).stockMilesimas).toBe(7000);
    expect((await movimientos(producto.id))[0]).toMatchObject({
      tipo: 'AJUSTE_MANUAL',
      cantidadMilesimas: -3000,
      motivo: 'Conteo de stock: Inventario mensual',
    });
    expect(await error('stock:ajustar', ajuste)).toBe('SIN_CAMBIOS');
  });

  it('ajuste por diferencia con motivo; nunca deja stock negativo', async () => {
    await datos('stock:ajustar', {
      modo: 'DIFERENCIA',
      productoId: producto.id,
      cantidadMilesimas: -2000,
      motivo: 'ROTURA_VENCIMIENTO',
      nota: '',
    });
    expect((await movimientos(producto.id))[0]?.motivo).toBe('Rotura o vencimiento');
    expect(
      await error('stock:ajustar', {
        modo: 'DIFERENCIA',
        productoId: producto.id,
        cantidadMilesimas: -9000,
        motivo: 'ROBO_PERDIDA',
        nota: '',
      }),
    ).toBe('STOCK_INSUFICIENTE');
    expect(
      await error('stock:ajustar', { modo: 'DIFERENCIA', productoId: producto.id, cantidadMilesimas: 1000, motivo: 'OTRO', nota: '' }),
    ).toBe('ENTRADA_INVALIDA');
  });

  it('corrige un ingreso sin modificarlo: agrega la diferencia y recuerda la cantidad efectiva', async () => {
    const [inicial] = await movimientos(producto.id);
    const ingreso = inicial!;
    await datos('stock:corregir', { movimientoId: ingreso.id, cantidadCorrectaMilesimas: 8000, motivo: 'Eran 8, no 10' });
    await datos('stock:corregir', { movimientoId: ingreso.id, cantidadCorrectaMilesimas: 12000, motivo: 'Eran 12' });

    const lista = await movimientos(producto.id);
    expect(lista.map((m) => [m.tipo, m.cantidadMilesimas, m.referenciaId])).toEqual([
      ['CORRECCION', 4000, ingreso.id],
      ['CORRECCION', -2000, ingreso.id],
      ['INGRESO', 10000, null],
    ]);
    // El ingreso original sigue intacto; su cantidad efectiva refleja las correcciones.
    expect(lista[2]).toMatchObject({ cantidadMilesimas: 10000, cantidadEfectivaMilesimas: 12000 });
    expect((await datos<Producto[]>('productos:listar'))[0]?.stockMilesimas).toBe(12000);

    expect(await error('stock:corregir', { movimientoId: ingreso.id, cantidadCorrectaMilesimas: 12000, motivo: 'x' })).toBe(
      'SIN_CAMBIOS',
    );
    expect(await error('stock:corregir', { movimientoId: ingreso.id, cantidadCorrectaMilesimas: -1000, motivo: 'x' })).toBe(
      'CANTIDAD_INVALIDA',
    );
    expect(await error('stock:corregir', { movimientoId: lista[0]!.id, cantidadCorrectaMilesimas: 0, motivo: 'x' })).toBe(
      'NO_CORREGIBLE',
    );
  });

  it('una corrección que dejaría stock negativo se rechaza', async () => {
    const [ingreso] = await movimientos(producto.id);
    await datos('stock:ajustar', { modo: 'CONTEO', productoId: producto.id, stockRealMilesimas: 1000, nota: '' });
    expect(
      await error('stock:corregir', { movimientoId: ingreso!.id, cantidadCorrectaMilesimas: 0, motivo: 'No llegó' }),
    ).toBe('STOCK_INSUFICIENTE');
  });

  it('el historial se pagina del más nuevo al más viejo', async () => {
    for (let i = 0; i < 44; i++) {
      await datos('stock:ingresar', { productoId: producto.id, cantidadMilesimas: 1000, nota: '' });
    }
    const primera = await datos<PaginaMovimientos>('stock:movimientos', { productoId: producto.id, limite: 30 });
    expect(primera.movimientos).toHaveLength(30);
    expect(primera.hayMas).toBe(true);
    const segunda = await datos<PaginaMovimientos>('stock:movimientos', {
      productoId: producto.id,
      limite: 30,
      antesDe: primera.movimientos.at(-1)!.id,
    });
    expect(segunda.movimientos).toHaveLength(15);
    expect(segunda.hayMas).toBe(false);
    expect(segunda.movimientos.at(-1)?.motivo).toBe('Stock inicial');
  });
});

describe('garantías de la base de datos (aunque un servicio se equivocara)', () => {
  let id: number;

  beforeEach(async () => {
    id = (await crear({ stockInicialMilesimas: 5000 })).id;
  });

  const insertar = (stockAnterior: number, cantidad: number) =>
    db
      .prepare(
        `INSERT INTO movimientos_stock (producto_id, tipo, cantidad, stock_anterior, stock_resultante, motivo, rol, creado_en)
         VALUES (?, 'AJUSTE_MANUAL', ?, ?, ?, 'prueba', 'OWNER', '2026-12-14T00:00:00Z')`,
      )
      .run(id, cantidad, stockAnterior, stockAnterior + cantidad);

  it('el stock no se puede escribir directamente', () => {
    expect(() => db.prepare('UPDATE productos SET stock = 999000 WHERE id = ?').run(id)).toThrow(/STOCK_SOLO_POR_MOVIMIENTOS/);
    expect(() =>
      db
        .prepare(
          "INSERT INTO productos (codigo, nombre, unidad, precio_centavos, stock, creado_en, actualizado_en) VALUES ('X', 'X', 'UNIDAD', 1, 5000, 'a', 'a')",
        )
        .run(),
    ).toThrow(/STOCK_SOLO_POR_MOVIMIENTOS/);
  });

  it('un movimiento que no parte del stock actual se rechaza', () => {
    expect(() => insertar(4000, 1000)).toThrow(/STOCK_DESACTUALIZADO/);
    expect(() => insertar(5000, -6000)).toThrow(/CHECK/);
    insertar(5000, -1000);
  });

  it('los movimientos no se modifican ni se borran', () => {
    expect(() => db.prepare('UPDATE movimientos_stock SET cantidad = 1').run()).toThrow(/MOVIMIENTOS_INMUTABLES/);
    expect(() => db.prepare('DELETE FROM movimientos_stock').run()).toThrow(/MOVIMIENTOS_INMUTABLES/);
    expect(() => db.prepare('DELETE FROM productos WHERE id = ?').run(id)).toThrow(/FOREIGN KEY/);
  });

  it('un producto por unidad no puede quedar con fracciones', () => {
    expect(() => insertar(5000, 500)).toThrow(/CHECK/);
  });
});

describe('saldo de stock = suma de movimientos', () => {
  /** Generador determinista: la misma semilla repite exactamente la misma secuencia. */
  function generador(semilla: number) {
    let estado = semilla;
    return (maximo: number) => {
      estado = (estado * 1103515245 + 12345) % 2 ** 31;
      return estado % maximo;
    };
  }

  it.each([7, 42, 2026])('se mantiene en 400 operaciones al azar, válidas e inválidas (semilla %i)', async (semilla) => {
    const azar = generador(semilla);
    const productos: Producto[] = [];
    for (let i = 0; i < 5; i++) {
      const kg = i % 2 === 1;
      productos.push(
        await crear({
          nombre: `Producto ${i}`,
          unidadVenta: kg ? 'KG' : 'UNIDAD',
          stockInicialMilesimas: azar(3) * (kg ? 777 : 1000),
        }),
      );
    }
    const esperado = new Map(productos.map((p) => [p.id, p.stockMilesimas]));
    let rechazadas = 0;

    for (let paso = 0; paso < 400; paso++) {
      const producto = productos[azar(productos.length)]!;
      const unidad = producto.unidadVenta === 'KG' ? 1 : 1000;
      const cantidad = (azar(20) + 1) * unidad * (producto.unidadVenta === 'KG' ? 37 : 1);
      let resultado: Resultado<unknown>;
      switch (azar(5)) {
        case 0:
          resultado = await llamar('stock:ingresar', { productoId: producto.id, cantidadMilesimas: cantidad, nota: '' });
          break;
        case 1:
          resultado = await llamar('stock:ajustar', {
            modo: 'DIFERENCIA',
            productoId: producto.id,
            cantidadMilesimas: -cantidad,
            motivo: 'ROBO_PERDIDA',
            nota: '',
          });
          break;
        case 2:
          resultado = await llamar('stock:ajustar', {
            modo: 'CONTEO',
            productoId: producto.id,
            stockRealMilesimas: azar(30) * unidad,
            nota: '',
          });
          break;
        case 3: {
          const historial = await movimientos(producto.id);
          const elegido = historial[azar(Math.max(historial.length, 1))];
          resultado = await llamar('stock:corregir', {
            movimientoId: elegido?.id ?? 1,
            cantidadCorrectaMilesimas: azar(10) * unidad,
            motivo: 'Corrección de prueba',
          });
          break;
        }
        default:
          // Cantidad inválida a propósito para un producto por unidad.
          resultado = await llamar('stock:ingresar', { productoId: producto.id, cantidadMilesimas: 1500, nota: '' });
      }
      if (!resultado.ok) {
        rechazadas++;
        expect(['STOCK_INSUFICIENTE', 'SIN_CAMBIOS', 'NO_CORREGIBLE', 'CANTIDAD_INVALIDA']).toContain(resultado.error.codigo);
      } else {
        const actualizado = resultado.datos as Producto;
        esperado.set(actualizado.id, actualizado.stockMilesimas);
      }

      // Después de cada operación, aceptada o rechazada: saldo = suma de movimientos.
      for (const p of productos) {
        const suma = (
          db.prepare('SELECT coalesce(sum(cantidad), 0) AS suma FROM movimientos_stock WHERE producto_id = ?').get(p.id) as {
            suma: number;
          }
        ).suma;
        const stock = (db.prepare('SELECT stock FROM productos WHERE id = ?').get(p.id) as { stock: number }).stock;
        expect(stock).toBe(suma);
        expect(stock).toBe(esperado.get(p.id));
      }
    }
    // La secuencia ejercita tanto caminos aceptados como rechazados.
    expect(rechazadas).toBeGreaterThan(20);
    expect(rechazadas).toBeLessThan(380);
  });
});
