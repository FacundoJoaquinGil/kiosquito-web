/** Estado de stock de un producto (puro, sin React). */
import type { Producto } from '../../../shared/modelos';

export function estaSinStock(producto: Producto): boolean {
  return producto.stockMilesimas <= 0;
}

export function esStockBajo(producto: Producto): boolean {
  return (
    producto.stockMinimoMilesimas !== null &&
    producto.stockMilesimas > 0 &&
    producto.stockMilesimas <= producto.stockMinimoMilesimas
  );
}

export function necesitaReposicion(producto: Producto): boolean {
  return estaSinStock(producto) || esStockBajo(producto);
}

export type ClaseEstadoStock = 'sin-stock' | 'stock-bajo' | 'stock-normal';

export function obtenerEstadoStock(producto: Producto): { texto: string; clase: ClaseEstadoStock } {
  if (estaSinStock(producto)) return { texto: 'Sin stock', clase: 'sin-stock' };
  if (esStockBajo(producto)) return { texto: 'Stock bajo', clase: 'stock-bajo' };
  return { texto: 'Stock normal', clase: 'stock-normal' };
}

/** Productos a reponer: primero los sin stock, después los de menor stock. */
export function productosAReponer(productos: readonly Producto[]): Producto[] {
  return productos
    .filter(necesitaReposicion)
    .sort((a, b) => {
      const sinA = estaSinStock(a);
      const sinB = estaSinStock(b);
      if (sinA !== sinB) return sinA ? -1 : 1;
      return a.stockMilesimas - b.stockMilesimas;
    });
}
