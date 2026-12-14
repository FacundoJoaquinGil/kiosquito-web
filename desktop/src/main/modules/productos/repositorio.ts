/**
 * SQL de categorías, productos y movimientos de stock. Sin reglas de negocio.
 * El encadenamiento de movimientos y la inmutabilidad los garantiza la base (migración 0003).
 */
import type { Base } from '../../db/conexion';
import type { Rol } from '../../../shared/contratos';
import type { UnidadVenta } from '../../../shared/dinero';
import type { Categoria, MovimientoStock, Producto, TipoMovimientoStock } from '../../../shared/modelos';

interface FilaProducto {
  id: number;
  codigo: string;
  nombre: string;
  descripcion: string | null;
  categoria_id: number | null;
  categoria: string | null;
  unidad: UnidadVenta;
  precio_centavos: number;
  stock: number;
  stock_minimo: number | null;
  activo: number;
  eliminado_en: string | null;
}

interface FilaMovimiento {
  id: number;
  producto_id: number;
  tipo: TipoMovimientoStock;
  cantidad: number;
  stock_anterior: number;
  stock_resultante: number;
  motivo: string | null;
  referencia_id: number | null;
  efectiva: number | null;
  rol: Rol;
  creado_en: string;
}

export interface DatosProducto {
  codigo: string;
  nombre: string;
  descripcion: string | null;
  categoriaId: number | null;
  unidadVenta: UnidadVenta;
  precioCentavos: number;
  stockMinimoMilesimas: number | null;
}

export interface NuevoMovimiento {
  productoId: number;
  tipo: TipoMovimientoStock;
  cantidad: number;
  stockAnterior: number;
  motivo: string | null;
  referenciaId: number | null;
  /** Venta, cancelación o devolución que lo origina (etapas 5 y 6). */
  ventaId?: number | null;
  rol: Rol;
  ahora: string;
}

function aProducto(fila: FilaProducto): Producto {
  return {
    id: fila.id,
    codigo: fila.codigo,
    nombre: fila.nombre,
    descripcion: fila.descripcion,
    categoriaId: fila.categoria_id,
    categoria: fila.categoria,
    unidadVenta: fila.unidad,
    precioCentavos: fila.precio_centavos,
    stockMilesimas: fila.stock,
    stockMinimoMilesimas: fila.stock_minimo,
    activo: fila.activo === 1,
    eliminado: fila.eliminado_en !== null,
  };
}

function aMovimiento(fila: FilaMovimiento): MovimientoStock {
  return {
    id: fila.id,
    productoId: fila.producto_id,
    tipo: fila.tipo,
    cantidadMilesimas: fila.cantidad,
    stockAnteriorMilesimas: fila.stock_anterior,
    stockResultanteMilesimas: fila.stock_resultante,
    motivo: fila.motivo,
    referenciaId: fila.referencia_id,
    cantidadEfectivaMilesimas: fila.efectiva,
    rol: fila.rol,
    fecha: fila.creado_en,
  };
}

const SELECCION_PRODUCTO = `
  SELECT p.id, p.codigo, p.nombre, p.descripcion, p.categoria_id, c.nombre AS categoria, p.unidad,
         p.precio_centavos, p.stock, p.stock_minimo, p.activo, p.eliminado_en
  FROM productos p LEFT JOIN categorias c ON c.id = p.categoria_id`;

const SELECCION_MOVIMIENTO = `
  SELECT m.id, m.producto_id, m.tipo, m.cantidad, m.stock_anterior, m.stock_resultante, m.motivo,
         m.referencia_id, m.rol, m.creado_en,
         CASE WHEN m.tipo IN ('INGRESO', 'AJUSTE_MANUAL')
              THEN m.cantidad + COALESCE((SELECT sum(c.cantidad) FROM movimientos_stock c
                                          WHERE c.referencia_id = m.id AND c.tipo = 'CORRECCION'), 0)
         END AS efectiva
  FROM movimientos_stock m`;

export class RepositorioProductos {
  private readonly sql;

  constructor(private readonly db: Base) {
    this.sql = {
      categorias: db.prepare<[], Categoria>(
        `SELECT c.id, c.nombre,
                (SELECT count(*) FROM productos p WHERE p.categoria_id = c.id AND p.eliminado_en IS NULL) AS productos
         FROM categorias c ORDER BY c.nombre COLLATE NOCASE`,
      ),
      categoria: db.prepare<[number], Categoria>(
        `SELECT c.id, c.nombre,
                (SELECT count(*) FROM productos p WHERE p.categoria_id = c.id AND p.eliminado_en IS NULL) AS productos
         FROM categorias c WHERE c.id = ?`,
      ),
      categoriaPorNombre: db.prepare<[string], { id: number }>('SELECT id FROM categorias WHERE nombre = ?'),
      productosDeCategoria: db.prepare<[number], { cantidad: number }>(
        'SELECT count(*) AS cantidad FROM productos WHERE categoria_id = ?',
      ),
      insertarCategoria: db.prepare('INSERT INTO categorias (nombre, creado_en) VALUES (?, ?)'),
      renombrarCategoria: db.prepare('UPDATE categorias SET nombre = ? WHERE id = ?'),
      borrarCategoria: db.prepare('DELETE FROM categorias WHERE id = ?'),

      productos: db.prepare<[], FilaProducto>(`${SELECCION_PRODUCTO} ORDER BY p.nombre COLLATE NOCASE, p.id`),
      producto: db.prepare<[number], FilaProducto>(`${SELECCION_PRODUCTO} WHERE p.id = ?`),
      productoPorCodigo: db.prepare<[string], { id: number; nombre: string; eliminado_en: string | null }>(
        'SELECT id, nombre, eliminado_en FROM productos WHERE codigo = ?',
      ),
      cantidadProductos: db.prepare<[], { cantidad: number }>('SELECT count(*) AS cantidad FROM productos'),
      insertarProducto: db.prepare(
        `INSERT INTO productos (codigo, nombre, descripcion, categoria_id, unidad, precio_centavos, stock_minimo,
                                creado_en, actualizado_en)
         VALUES (@codigo, @nombre, @descripcion, @categoriaId, @unidadVenta, @precioCentavos, @stockMinimoMilesimas,
                 @ahora, @ahora)`,
      ),
      actualizarProducto: db.prepare(
        `UPDATE productos SET codigo = @codigo, nombre = @nombre, descripcion = @descripcion,
           categoria_id = @categoriaId, unidad = @unidadVenta, precio_centavos = @precioCentavos,
           stock_minimo = @stockMinimoMilesimas, activo = @activo, actualizado_en = @ahora
         WHERE id = @id`,
      ),
      darDeBaja: db.prepare('UPDATE productos SET eliminado_en = ?, actualizado_en = ? WHERE id = ?'),
      restaurar: db.prepare('UPDATE productos SET eliminado_en = NULL, actualizado_en = ? WHERE id = ?'),
      borrarProducto: db.prepare('DELETE FROM productos WHERE id = ?'),

      cantidadMovimientos: db.prepare<[number], { cantidad: number }>(
        'SELECT count(*) AS cantidad FROM movimientos_stock WHERE producto_id = ?',
      ),
      movimiento: db.prepare<[number], FilaMovimiento>(`${SELECCION_MOVIMIENTO} WHERE m.id = ?`),
      movimientos: db.prepare<[number, number, number], FilaMovimiento>(
        `${SELECCION_MOVIMIENTO} WHERE m.producto_id = ? AND m.id < ? ORDER BY m.id DESC LIMIT ?`,
      ),
      insertarMovimiento: db.prepare(
        `INSERT INTO movimientos_stock (producto_id, tipo, cantidad, stock_anterior, stock_resultante, motivo,
                                        referencia_id, venta_id, rol, creado_en)
         VALUES (@productoId, @tipo, @cantidad, @stockAnterior, @stockAnterior + @cantidad, @motivo,
                 @referenciaId, @ventaId, @rol, @ahora)`,
      ),
      sumaMovimientos: db.prepare<[number], { suma: number | null }>(
        'SELECT sum(cantidad) AS suma FROM movimientos_stock WHERE producto_id = ?',
      ),
    };
  }

  /** Ejecuta varias operaciones como una sola: o todas o ninguna. */
  transaccion<T>(trabajo: () => T): T {
    return this.db.transaction(trabajo).immediate();
  }

  /* ---------- Categorías ---------- */

  categorias(): Categoria[] {
    return this.sql.categorias.all();
  }

  categoria(id: number): Categoria | undefined {
    return this.sql.categoria.get(id);
  }

  categoriaPorNombre(nombre: string): number | undefined {
    return this.sql.categoriaPorNombre.get(nombre)?.id;
  }

  productosDeCategoria(id: number): number {
    return this.sql.productosDeCategoria.get(id)?.cantidad ?? 0;
  }

  crearCategoria(nombre: string, ahora: string): number {
    return Number(this.sql.insertarCategoria.run(nombre, ahora).lastInsertRowid);
  }

  renombrarCategoria(id: number, nombre: string): void {
    this.sql.renombrarCategoria.run(nombre, id);
  }

  borrarCategoria(id: number): void {
    this.sql.borrarCategoria.run(id);
  }

  /* ---------- Productos ---------- */

  productos(): Producto[] {
    return this.sql.productos.all().map(aProducto);
  }

  producto(id: number): Producto | undefined {
    const fila = this.sql.producto.get(id);
    return fila ? aProducto(fila) : undefined;
  }

  productoPorCodigo(codigo: string): { id: number; nombre: string; eliminado: boolean } | undefined {
    const fila = this.sql.productoPorCodigo.get(codigo);
    return fila ? { id: fila.id, nombre: fila.nombre, eliminado: fila.eliminado_en !== null } : undefined;
  }

  cantidadProductos(): number {
    return this.sql.cantidadProductos.get()?.cantidad ?? 0;
  }

  crearProducto(datos: DatosProducto, ahora: string): number {
    return Number(this.sql.insertarProducto.run({ ...datos, ahora }).lastInsertRowid);
  }

  actualizarProducto(id: number, datos: DatosProducto & { activo: boolean }, ahora: string): void {
    this.sql.actualizarProducto.run({ ...datos, id, activo: datos.activo ? 1 : 0, ahora });
  }

  darDeBaja(id: number, ahora: string): void {
    this.sql.darDeBaja.run(ahora, ahora, id);
  }

  restaurar(id: number, ahora: string): void {
    this.sql.restaurar.run(ahora, id);
  }

  borrarProducto(id: number): void {
    this.sql.borrarProducto.run(id);
  }

  /* ---------- Movimientos ---------- */

  tieneMovimientos(productoId: number): boolean {
    return (this.sql.cantidadMovimientos.get(productoId)?.cantidad ?? 0) > 0;
  }

  movimiento(id: number): MovimientoStock | undefined {
    const fila = this.sql.movimiento.get(id);
    return fila ? aMovimiento(fila) : undefined;
  }

  /** Movimientos de un producto, del más nuevo al más viejo. */
  movimientos(productoId: number, antesDe: number, limite: number): MovimientoStock[] {
    return this.sql.movimientos.all(productoId, antesDe, limite).map(aMovimiento);
  }

  insertarMovimiento(movimiento: NuevoMovimiento): number {
    return Number(this.sql.insertarMovimiento.run({ ventaId: null, ...movimiento }).lastInsertRowid);
  }

  /** Suma de todos los movimientos de un producto (para verificar el saldo). */
  sumaMovimientos(productoId: number): number {
    return this.sql.sumaMovimientos.get(productoId)?.suma ?? 0;
  }
}
