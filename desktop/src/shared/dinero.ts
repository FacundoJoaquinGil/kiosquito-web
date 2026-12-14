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

/** Una cantidad es válida para la unidad: por unidad, solo enteras; por kilo, hasta el gramo. */
export function esCantidadValida(milesimas: number, unidad: UnidadVenta): boolean {
  return Number.isSafeInteger(milesimas) && (unidad === 'KG' || milesimas % MILESIMAS_POR_UNIDAD === 0);
}

/**
 * Lee un número escrito como en Argentina: "1.234,5", "1234,50", "1234.5" o "1234".
 * Un solo punto seguido de 1 o 2 dígitos se toma como coma decimal ("12.5" = doce y medio);
 * con 3 dígitos detrás se toma como separador de miles ("1.234" = mil doscientos treinta y cuatro).
 * Devuelve null si el texto no es un número positivo o cero.
 */
function leerDecimal(texto: string, maximoDecimales: number): { entero: string; decimales: string } | null {
  let limpio = texto.trim().replace(/^\$\s*/, '').replace(/\s/g, '');
  if (limpio === '') return null;
  if (limpio.includes(',')) {
    limpio = limpio.replace(/\./g, '').replace(',', '.');
  } else {
    const puntos = limpio.split('.').length - 1;
    if (puntos > 1 || /\.\d{3}$/.test(limpio)) limpio = limpio.replace(/\./g, '');
  }
  const partes = /^(\d+)(?:\.(\d*))?$/.exec(limpio);
  if (!partes) return null;
  const decimales = (partes[2] ?? '').replace(/0+$/, '');
  if (decimales.length > maximoDecimales) return null;
  return { entero: partes[1] ?? '0', decimales };
}

/** "$ 1.800,50" → 180050 centavos. Null si no es un importe válido (más de 2 decimales, letras, negativo). */
export function parsearImporte(texto: string): number | null {
  const numero = leerDecimal(texto, 2);
  if (!numero) return null;
  const centavos = Number(numero.entero) * 100 + Number(numero.decimales.padEnd(2, '0'));
  return Number.isSafeInteger(centavos) ? centavos : null;
}

/** "2,5" kg → 2500 milésimas; "12" unidades → 12000. Null si no corresponde a la unidad. */
export function parsearCantidad(texto: string, unidad: UnidadVenta): number | null {
  const numero = leerDecimal(texto, unidad === 'KG' ? 3 : 0);
  if (!numero) return null;
  const milesimas = Number(numero.entero) * MILESIMAS_POR_UNIDAD + Number(numero.decimales.padEnd(3, '0'));
  return Number.isSafeInteger(milesimas) ? milesimas : null;
}

/** Texto editable para un campo: 180050 → "1800,50"; 2500 kg → "2,5". */
export function importeEditable(centavos: number): string {
  const resto = centavos % 100;
  return resto === 0 ? String(centavos / 100) : `${Math.trunc(centavos / 100)},${String(resto).padStart(2, '0')}`;
}

export function cantidadEditable(milesimas: number, unidad: UnidadVenta): string {
  if (unidad === 'UNIDAD') return String(Math.trunc(milesimas / MILESIMAS_POR_UNIDAD));
  const resto = milesimas % MILESIMAS_POR_UNIDAD;
  const entero = Math.trunc(milesimas / MILESIMAS_POR_UNIDAD);
  return resto === 0 ? String(entero) : `${entero},${String(resto).padStart(3, '0').replace(/0+$/, '')}`;
}
