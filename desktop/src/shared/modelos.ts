/**
 * Forma de los datos comerciales tal como viajan entre los servicios y la interfaz.
 * Sigue el modelo de datos aprobado (sección 10.4 del diseño). Cada etapa agrega
 * los contratos IPC que los devuelven.
 */
import type { UnidadVenta } from './dinero';

export interface Producto {
  id: string;
  /** Código interno, único. */
  codigo: string;
  nombre: string;
  descripcion: string | null;
  categoria: string | null;
  unidadVenta: UnidadVenta;
  /** Precio de venta por unidad o por kilo, en centavos. */
  precioCentavos: number;
  stockMilesimas: number;
  /** Debajo de este stock el producto figura como "stock bajo". Null: sin aviso. */
  stockMinimoMilesimas: number | null;
  activo: boolean;
}

export const METODOS_PAGO = ['EFECTIVO', 'TRANSFERENCIA', 'TARJETA'] as const;
export type MetodoPago = (typeof METODOS_PAGO)[number];

export const NOMBRE_METODO_PAGO: Record<MetodoPago, string> = {
  EFECTIVO: 'Efectivo',
  TRANSFERENCIA: 'Transferencia',
  TARJETA: 'Tarjeta',
};

export interface ResumenVenta {
  id: string;
  numero: number;
  /** Fecha y hora ISO-8601. */
  fecha: string;
  /** Descripción corta de los productos ("Coca-Cola 500 ml x2, Alfajor"). */
  detalle: string;
  totalCentavos: number;
  metodoPago: MetodoPago;
}

export type TipoMovimientoRegistro = 'VENTA' | 'INGRESO' | 'EGRESO';

/** Una línea del registro del día: ventas y movimientos manuales de caja. */
export interface MovimientoRegistro {
  id: string;
  tipo: TipoMovimientoRegistro;
  descripcion: string;
  detalle: string;
  fecha: string;
  importeCentavos: number;
}
