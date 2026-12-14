/** SQL de ventas e ítems. Sin reglas de negocio (ver migración 0005 y ServicioVentas). */
import type { Base } from '../../db/conexion';
import type { Rol } from '../../../shared/contratos';
import type { UnidadVenta } from '../../../shared/dinero';
import type { EstadoVenta, ItemVenta, MetodoPago } from '../../../shared/modelos';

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
      items: db.prepare<[number], FilaItem>('SELECT * FROM items_venta WHERE venta_id = ? ORDER BY id'),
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
      totalesEntre: db.prepare<[string, string], { metodo_pago: MetodoPago; total: number; cantidad: number }>(
        `SELECT metodo_pago, sum(total_centavos) AS total, count(*) AS cantidad
         FROM ventas WHERE creado_en >= ? AND creado_en < ? AND estado <> 'CANCELADA' GROUP BY metodo_pago`,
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
    }));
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
