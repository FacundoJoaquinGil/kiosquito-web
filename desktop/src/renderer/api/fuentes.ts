/**
 * Fuentes de datos de la interfaz.
 *
 * Cada etapa reemplaza su función por la llamada a su servicio. Mientras un servicio no
 * existe, su función devuelve una lista vacía: nunca datos inventados en la app real.
 *
 *   listarProductos         → etapa 3, conectada (window.kiosquito.productos.listar)
 *   listarMovimientosDelDia → etapa 4, conectada para la caja; las ventas se suman en la etapa 5
 *   listarUltimasVentas     → etapa 5 (window.kiosquito.ventas.ultimas)
 *   resumenDelDia           → etapa 7 (window.kiosquito.reportes.resumenDelDia)
 *
 * Con `npm run build:demo` (y solo así) las ventas y movimientos de caja salen de demo.ts, y
 * los productos de demostración se cargan en la base real a través de los servicios.
 */
import type { MovimientoRegistro, Producto, ResumenVenta } from '../../shared/modelos';
import { llamar } from './llamar';

/** Constante resuelta al compilar: en la compilación normal es false y la rama demo desaparece. */
export const DATOS_DEMO = import.meta.env.VITE_DATOS_DEMO === '1';

/** Todos los productos, incluidos inactivos y dados de baja (cada pantalla filtra lo suyo). */
export async function listarProductos(): Promise<Producto[]> {
  const productos = await llamar(window.kiosquito.productos.listar());
  if (DATOS_DEMO && productos.length === 0) {
    const sembrados = await (await import('./demo')).sembrarProductosDemo();
    if (sembrados) return llamar(window.kiosquito.productos.listar());
  }
  return productos;
}

/** Ingresos y egresos de caja de hoy (y, desde la etapa 5, las ventas). */
export async function listarMovimientosDelDia(): Promise<MovimientoRegistro[]> {
  let movimientos = await llamar(window.kiosquito.caja.movimientosDelDia());
  if (DATOS_DEMO) {
    const demo = await import('./demo');
    if (movimientos.length === 0 && (await demo.sembrarCajaDemo())) {
      movimientos = await llamar(window.kiosquito.caja.movimientosDelDia());
    }
    return [...demo.VENTAS_REGISTRO_DEMO, ...movimientos].sort((a, b) => b.fecha.localeCompare(a.fecha));
  }
  return movimientos;
}

export async function listarUltimasVentas(limite: number): Promise<ResumenVenta[]> {
  if (DATOS_DEMO) return (await import('./demo')).VENTAS_DEMO.slice(0, limite);
  return [];
}

export interface ResumenDelDia {
  totalVendidoCentavos: number;
  cantidadVentas: number;
}

export async function resumenDelDia(): Promise<ResumenDelDia> {
  if (DATOS_DEMO) return (await import('./demo')).RESUMEN_DEMO;
  return { totalVendidoCentavos: 0, cantidadVentas: 0 };
}
