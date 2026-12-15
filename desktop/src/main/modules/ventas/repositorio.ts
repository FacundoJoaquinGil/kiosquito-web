/** SQL de ventas e ítems. Sin reglas de negocio (ver migración 0005 y ServicioVentas). */
import type { Base } from '../../db/conexion';
import type { Rol } from '../../../shared/contratos';
import type { UnidadVenta } from '../../../shared/dinero';
import type { Devolucion, EstadoVenta, ItemVenta, MetodoPago, TipoDevolucion } from '../../../shared/modelos';

export interface FilaVenta {
  id: number;
  numero: number;
  clave_idempotencia: string;
  estado: EstadoVenta;
  metodo_pago: MetodoPago;
  total_centavos: number;
  paga_con_centavos: number | null;
  sesion_caja_id: number;
  rol: Rol;
  creado_en: string;
}

interface FilaItem {
  id: number;
  producto_id: number;
  codigo: string;
  nombre: string;
  unidad: UnidadVenta;
  precio_unitario_centavos: number;
  cantidad: number;
  subtotal_centavos: number;
  cantidad_devuelta: number;
  importe_devuelto: number;
}

export interface FilaDevolucion {
  id: number;
  venta_id: number;
  tipo: TipoDevolucion;
  clave_idempotencia: string;
  motivo: string;
  importe_centavos: number;
  metodo_pago: MetodoPago;
  reintegro_entregado: number;
  reintegro_entregado_en: string | null;
  sesion_caja_id: number | null;
  rol: Rol;
  creado_en: string;
}

interface FilaItemDevuelto {
  item_venta_id: number;
  nombre: string;
  unidad: UnidadVenta;
  cantidad: number;
  importe_centavos: number;
  repone_stock: number;
}

export interface NuevaFilaVenta {
  numero: number;
  clave: string;
  metodoPago: MetodoPago;
  total: number;
  pagaCon: number | null;
  sesionCajaId: number;
  rol: Rol;
  ahora: string;
}

export interface NuevoItem {
  ventaId: number;
  productoId: number;
  codigo: string;
  nombre: string;
  unidad: UnidadVenta;
  precio: number;
  cantidad: number;
  subtotal: number;
}

export class RepositorioVentas {
  private readonly sql;

  constructor(private readonly db: Base) {
    this.sql = {
      porClave: db.prepare<[string], { id: number }>('SELECT id FROM ventas WHERE clave_idempotencia = ?'),
      venta: db.prepare<[number], FilaVenta>('SELECT * FROM ventas WHERE id = ?'),
      items: db.prepare<[number], FilaItem>(
        `SELECT iv.*, coalesce((SELECT sum(d.importe_centavos) FROM items_devolucion d WHERE d.item_venta_id = iv.id), 0)
                AS importe_devuelto
         FROM items_venta iv WHERE iv.venta_id = ? ORDER BY iv.id`,
      ),
      devolucionPorClave: db.prepare<[string], { id: number }>('SELECT id FROM devoluciones WHERE clave_idempotencia = ?'),
      devolucion: db.prepare<[number], FilaDevolucion>('SELECT * FROM devoluciones WHERE id = ?'),
      devolucionesDeVenta: db.prepare<[number], FilaDevolucion>('SELECT * FROM devoluciones WHERE venta_id = ? ORDER BY id'),
      devolucionesEntre: db.prepare<[string, string], FilaDevolucion & { numero: number }>(
        `SELECT d.*, v.numero FROM devoluciones d JOIN ventas v ON v.id = d.venta_id
         WHERE d.creado_en >= ? AND d.creado_en < ? ORDER BY d.id DESC`,
      ),
      devolucionesPagina: db.prepare<[number, string | null, string | null, number], FilaDevolucion & { numero: number }>(
        `SELECT d.*, v.numero FROM devoluciones d JOIN ventas v ON v.id = d.venta_id
         WHERE d.id < ? AND (? IS NULL OR d.rol = ?) ORDER BY d.id DESC LIMIT ?`,
      ),
      itemsDevueltos: db.prepare<[number], FilaItemDevuelto>(
        `SELECT di.item_venta_id, iv.nombre, iv.unidad, di.cantidad, di.importe_centavos, di.repone_stock
         FROM items_devolucion di JOIN items_venta iv ON iv.id = di.item_venta_id
         WHERE di.devolucion_id = ? ORDER BY di.id`,
      ),
      insertarDevolucion: db.prepare(
        `INSERT INTO devoluciones (venta_id, tipo, clave_idempotencia, motivo, importe_centavos, metodo_pago,
                                   reintegro_entregado, reintegro_entregado_en, sesion_caja_id, rol, creado_en)
         VALUES (@ventaId, @tipo, @clave, @motivo, @importe, @metodoPago, @entregado, @entregadoEn, @sesionCajaId, @rol, @ahora)`,
      ),
      insertarItemDevuelto: db.prepare(
        `INSERT INTO items_devolucion (devolucion_id, item_venta_id, cantidad, importe_centavos, repone_stock)
         VALUES (@devolucionId, @itemVentaId, @cantidad, @importe, @reponeStock)`,
      ),
      cambiarEstado: db.prepare('UPDATE ventas SET estado = ? WHERE id = ?'),
      marcarEntregado: db.prepare('UPDATE devoluciones SET reintegro_entregado = 1, reintegro_entregado_en = ? WHERE id = ?'),
      devolucionesTotalesEntre: db.prepare<[string, string], { metodo_pago: MetodoPago; total: number }>(
        `SELECT metodo_pago, sum(importe_centavos) AS total FROM devoluciones
         WHERE creado_en >= ? AND creado_en < ? GROUP BY metodo_pago`,
      ),
      siguienteNumero: db.prepare<[], { numero: number }>('SELECT coalesce(max(numero), 0) + 1 AS numero FROM ventas'),
      insertar: db.prepare(
        `INSERT INTO ventas (numero, clave_idempotencia, metodo_pago, total_centavos, paga_con_centavos, sesion_caja_id, rol, creado_en)
         VALUES (@numero, @clave, @metodoPago, @total, @pagaCon, @sesionCajaId, @rol, @ahora)`,
      ),
      insertarItem: db.prepare(
        `INSERT INTO items_venta (venta_id, producto_id, codigo, nombre, unidad, precio_unitario_centavos, cantidad, subtotal_centavos)
         VALUES (@ventaId, @productoId, @codigo, @nombre, @unidad, @precio, @cantidad, @subtotal)`,
      ),
      pagina: db.prepare<[number, string, number], FilaVenta>(
        'SELECT * FROM ventas WHERE id < ? AND creado_en >= ? ORDER BY id DESC LIMIT ?',
      ),
      entre: db.prepare<[string, string], FilaVenta>(
        'SELECT * FROM ventas WHERE creado_en >= ? AND creado_en < ? ORDER BY id DESC',
      ),
      // Ventas brutas del día (también las que después se cancelaron: la cancelación se descuenta el día que ocurre).
      totalesEntre: db.prepare<[string, string], { metodo_pago: MetodoPago; total: number; cantidad: number }>(
        `SELECT metodo_pago, sum(total_centavos) AS total, sum(estado <> 'CANCELADA') AS cantidad
         FROM ventas WHERE creado_en >= ? AND creado_en < ? GROUP BY metodo_pago`,
      ),
    };
  }

  transaccion<T>(trabajo: () => T): T {
    return this.db.transaction(trabajo).immediate();
  }

  porClave(clave: string): number | undefined {
    return this.sql.porClave.get(clave)?.id;
  }

  venta(id: number): FilaVenta | undefined {
    return this.sql.venta.get(id);
  }

  items(ventaId: number): ItemVenta[] {
    return this.sql.items.all(ventaId).map((fila) => ({
      id: fila.id,
      productoId: fila.producto_id,
      codigo: fila.codigo,
      nombre: fila.nombre,
      unidad: fila.unidad,
      precioUnitarioCentavos: fila.precio_unitario_centavos,
      cantidadMilesimas: fila.cantidad,
      subtotalCentavos: fila.subtotal_centavos,
      cantidadDevueltaMilesimas: fila.cantidad_devuelta,
      importeDevueltoCentavos: fila.importe_devuelto,
    }));
  }

  /* ---------- Devoluciones ---------- */

  devolucionPorClave(clave: string): number | undefined {
    return this.sql.devolucionPorClave.get(clave)?.id;
  }

  devolucion(id: number): Devolucion | undefined {
    const fila = this.sql.devolucion.get(id);
    return fila ? this.aDevolucion(fila) : undefined;
  }

  devolucionesDeVenta(ventaId: number): Devolucion[] {
    return this.sql.devolucionesDeVenta.all(ventaId).map((fila) => this.aDevolucion(fila));
  }

  devolucionesEntre(desde: string, hasta: string): (Devolucion & { numeroVenta: number })[] {
    return this.sql.devolucionesEntre.all(desde, hasta).map((fila) => ({ ...this.aDevolucion(fila), numeroVenta: fila.numero }));
  }

  devolucionesPagina(antesDe: number, rol: Rol | null, limite: number): (Devolucion & { numeroVenta: number })[] {
    return this.sql.devolucionesPagina
      .all(antesDe, rol, rol, limite)
      .map((fila) => ({ ...this.aDevolucion(fila), numeroVenta: fila.numero }));
  }

  devolucionesTotalesEntre(desde: string, hasta: string): { metodo_pago: MetodoPago; total: number }[] {
    return this.sql.devolucionesTotalesEntre.all(desde, hasta);
  }

  insertarDevolucion(devolucion: {
    ventaId: number;
    tipo: TipoDevolucion;
    clave: string;
    motivo: string;
    importe: number;
    metodoPago: MetodoPago;
    entregado: boolean;
    sesionCajaId: number | null;
    rol: Rol;
    ahora: string;
  }): number {
    return Number(
      this.sql.insertarDevolucion.run({
        ...devolucion,
        entregado: devolucion.entregado ? 1 : 0,
        entregadoEn: devolucion.entregado ? devolucion.ahora : null,
      }).lastInsertRowid,
    );
  }

  insertarItemDevuelto(item: { devolucionId: number; itemVentaId: number; cantidad: number; importe: number; reponeStock: boolean }): void {
    this.sql.insertarItemDevuelto.run({ ...item, reponeStock: item.reponeStock ? 1 : 0 });
  }

  cambiarEstado(ventaId: number, estado: EstadoVenta): void {
    this.sql.cambiarEstado.run(estado, ventaId);
  }

  marcarEntregado(devolucionId: number, ahora: string): void {
    this.sql.marcarEntregado.run(ahora, devolucionId);
  }

  private aDevolucion(fila: FilaDevolucion): Devolucion {
    return {
      id: fila.id,
      ventaId: fila.venta_id,
      tipo: fila.tipo,
      motivo: fila.motivo,
      importeCentavos: fila.importe_centavos,
      metodoPago: fila.metodo_pago,
      reintegroEntregado: fila.reintegro_entregado === 1,
      reintegroEntregadoEn: fila.reintegro_entregado_en,
      items: this.sql.itemsDevueltos.all(fila.id).map((item) => ({
        itemVentaId: item.item_venta_id,
        nombre: item.nombre,
        unidad: item.unidad,
        cantidadMilesimas: item.cantidad,
        importeCentavos: item.importe_centavos,
        reponeStock: item.repone_stock === 1,
      })),
      rol: fila.rol,
      fecha: fila.creado_en,
    };
  }

  siguienteNumero(): number {
    return this.sql.siguienteNumero.get()!.numero;
  }

  insertar(venta: NuevaFilaVenta): number {
    return Number(this.sql.insertar.run(venta).lastInsertRowid);
  }

  insertarItem(item: NuevoItem): void {
    this.sql.insertarItem.run(item);
  }

  pagina(antesDe: number, desde: string, limite: number): FilaVenta[] {
    return this.sql.pagina.all(antesDe, desde, limite);
  }

  entre(desde: string, hasta: string): FilaVenta[] {
    return this.sql.entre.all(desde, hasta);
  }

  totalesEntre(desde: string, hasta: string): { metodo_pago: MetodoPago; total: number; cantidad: number }[] {
    return this.sql.totalesEntre.all(desde, hasta);
  }
}
