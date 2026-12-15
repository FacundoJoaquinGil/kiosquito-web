/**
 * Reglas puras de devoluciones, compartidas por el proceso principal (que decide) y la
 * interfaz (que muestra el importe antes de confirmar).
 */
import { calcularImporte } from './dinero';
import type { ItemVenta } from './modelos';

/** Cantidad del ítem que todavía se puede devolver. */
export function cantidadDevolvible(item: ItemVenta): number {
  return item.cantidadMilesimas - item.cantidadDevueltaMilesimas;
}

/**
 * Importe a reintegrar por devolver `cantidad` de un ítem.
 * Si se devuelve todo lo que queda, se reintegra exactamente lo que falta del subtotal: así,
 * aunque haya redondeos en devoluciones parciales, la suma de lo reintegrado es igual al
 * subtotal cobrado, ni un centavo más ni uno menos.
 */
export function importeADevolver(item: ItemVenta, cantidad: number): number {
  const restante = item.subtotalCentavos - item.importeDevueltoCentavos;
  if (cantidad >= cantidadDevolvible(item)) return restante;
  return Math.min(calcularImporte(item.precioUnitarioCentavos, cantidad), restante);
}
