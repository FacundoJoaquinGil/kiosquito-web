/**
 * Lectura del buscador de la venta (pura, sin React).
 *
 * El lector de códigos escribe el código y Enter. Un número seguido de * antes del código
 * agrega varias unidades: "6*7790040123456" agrega seis. Sin código exacto, si la búsqueda
 * deja un solo producto, Enter agrega ese.
 */
import type { Producto } from '../../../shared/modelos';
import { coincide } from '../../ui/texto';

export interface EntradaBuscador {
  /** Unidades a agregar (1 si no se escribió "N*"). */
  multiplicador: number;
  termino: string;
}

export function interpretarEntrada(texto: string): EntradaBuscador {
  const partes = /^\s*(\d{1,4})\s*\*\s*(.*)$/.exec(texto);
  if (!partes) return { multiplicador: 1, termino: texto.trim() };
  return { multiplicador: Math.max(1, Number(partes[1])), termino: (partes[2] ?? '').trim() };
}

/** Producto a agregar con Enter: código exacto (sin importar mayúsculas) o único resultado. */
export function productoParaEnter(productos: readonly Producto[], termino: string): Producto | null {
  if (termino === '') return null;
  const codigo = termino.toLowerCase();
  const exacto = productos.find((p) => p.codigo.toLowerCase() === codigo);
  if (exacto) return exacto;
  const encontrados = productos.filter((p) => coincide(termino, p.nombre, p.codigo));
  return encontrados.length === 1 ? encontrados[0]! : null;
}

/** Clave de idempotencia de una venta: 32 caracteres hexadecimales al azar. */
export function generarClave(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
}
