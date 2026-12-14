/**
 * Reglas únicas de dinero y cantidades. Las usan la interfaz (para mostrar) y los
 * servicios (para guardar), así un importe nunca se calcula de dos maneras distintas.
 *
 * - Importes: centavos enteros. Nunca números con coma.
 * - Cantidades: milésimas enteras. 1 unidad = 1000; 250 g de un producto por kilo = 250.
 */

export type UnidadVenta = 'UNIDAD' | 'KG';

export const MILESIMAS_POR_UNIDAD = 1000;

/**
 * Importe de una línea: precio unitario (por unidad o por kilo) × cantidad.
 * Redondea al centavo más cercano (los importes positivos de .5 van hacia arriba).
 */
export function calcularImporte(precioCentavos: number, cantidadMilesimas: number): number {
  if (!Number.isSafeInteger(precioCentavos) || !Number.isSafeInteger(cantidadMilesimas)) {
    throw new RangeError('Precio y cantidad deben ser enteros');
  }
  return Math.round((precioCentavos * cantidadMilesimas) / MILESIMAS_POR_UNIDAD);
}

const FORMATO_ENTERO = new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', maximumFractionDigits: 0 });
const FORMATO_CENTAVOS = new Intl.NumberFormat('es-AR', {
  style: 'currency',
  currency: 'ARS',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** "$ 1.800" si no hay centavos; "$ 1.800,50" si los hay. */
export function formatearDinero(centavos: number): string {
  return centavos % 100 === 0 ? FORMATO_ENTERO.format(centavos / 100) : FORMATO_CENTAVOS.format(centavos / 100);
}

const FORMATO_KG = new Intl.NumberFormat('es-AR', { minimumFractionDigits: 0, maximumFractionDigits: 3 });

/** "12" para unidades; "1,25 kg" para productos por kilo. */
export function formatearCantidad(milesimas: number, unidad: UnidadVenta): string {
  if (unidad === 'KG') return `${FORMATO_KG.format(milesimas / MILESIMAS_POR_UNIDAD)} kg`;
  return String(Math.trunc(milesimas / MILESIMAS_POR_UNIDAD));
}
