/** Consultas de solo lectura para las estadísticas. Sin reglas de negocio. */
import type { Base } from '../../db/conexion';
import type { Rol } from '../../../shared/contratos';
import type { UnidadVenta } from '../../../shared/dinero';
import type { EstadoVenta, MetodoPago } from '../../../shared/modelos';

export interface FilaVentaReporte {
  creado_en: string;
  metodo_pago: MetodoPago;
  total_centavos: number;
  estado: EstadoVenta;
}

export interface FilaDevolucionReporte {
  creado_en: string;
  metodo_pago: MetodoPago;
  importe_centavos: number;
  rol: Rol;
}

export interface FilaMasVendido {
  producto_id: number;
  nombre: string;
  unidad: UnidadVenta;
  cantidad: number;
  importe: number;
}

export class RepositorioReportes {
  private readonly sql;

  constructor(db: Base) {
    this.sql = {
      ventas: db.prepare<[string, string], FilaVentaReporte>(
        'SELECT creado_en, metodo_pago, total_centavos, estado FROM ventas WHERE creado_en >= ? AND creado_en < ?',
      ),
      devoluciones: db.prepare<[string, string], FilaDevolucionReporte>(
        'SELECT creado_en, metodo_pago, importe_centavos, rol FROM devoluciones WHERE creado_en >= ? AND creado_en < ?',
      ),
      // Lo vendido en el período menos lo que se devolvió de esas mismas ventas (en cualquier fecha).
      masVendidos: db.prepare<[string, string, number], FilaMasVendido>(
        `SELECT iv.producto_id, p.nombre, iv.unidad,
                sum(iv.cantidad - iv.cantidad_devuelta) AS cantidad,
                sum(iv.subtotal_centavos - coalesce(d.devuelto, 0)) AS importe
         FROM items_venta iv
         JOIN ventas v ON v.id = iv.venta_id
         JOIN productos p ON p.id = iv.producto_id
         LEFT JOIN (SELECT item_venta_id, sum(importe_centavos) AS devuelto FROM items_devolucion GROUP BY item_venta_id) d
           ON d.item_venta_id = iv.id
         WHERE v.creado_en >= ? AND v.creado_en < ?
         GROUP BY iv.producto_id
         HAVING sum(iv.subtotal_centavos - coalesce(d.devuelto, 0)) > 0
         ORDER BY 5 DESC, 4 DESC
         LIMIT ?`,
      ),
      cierres: db.prepare<[string, string], { cierres: number; diferencia: number; faltantes: number; sobrantes: number }>(
        `SELECT count(*) AS cierres,
                coalesce(sum(diferencia_centavos), 0) AS diferencia,
                coalesce(-sum(CASE WHEN diferencia_centavos < 0 THEN diferencia_centavos END), 0) AS faltantes,
                coalesce(sum(CASE WHEN diferencia_centavos > 0 THEN diferencia_centavos END), 0) AS sobrantes
         FROM sesiones_caja WHERE estado = 'CERRADA' AND cerrada_en >= ? AND cerrada_en < ?`,
      ),
    };
  }

  ventas(desde: string, hasta: string): FilaVentaReporte[] {
    return this.sql.ventas.all(desde, hasta);
  }

  devoluciones(desde: string, hasta: string): FilaDevolucionReporte[] {
    return this.sql.devoluciones.all(desde, hasta);
  }

  masVendidos(desde: string, hasta: string, limite: number): FilaMasVendido[] {
    return this.sql.masVendidos.all(desde, hasta, limite);
  }

  cierres(desde: string, hasta: string) {
    return this.sql.cierres.get(desde, hasta)!;
  }
}
