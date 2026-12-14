/**
 * Fuentes de datos de la interfaz.
 *
 * Etapa 1: la interfaz está migrada pero los servicios comerciales todavía no existen,
 * así que no hay productos, ventas ni movimientos: estas funciones devuelven listas vacías.
 * Nunca devuelven datos inventados en la app real. Cada etapa reemplaza su función por la
 * llamada a su servicio:
 *
 *   listarProductos         → etapa 3 (window.kiosquito.productos.listar)
 *   listarMovimientosDelDia → etapas 4 y 5 (caja y ventas)
 *   listarUltimasVentas     → etapa 5 (window.kiosquito.ventas.ultimas)
 *   resumenDelDia           → etapa 7 (window.kiosquito.reportes.resumenDelDia)
 *   obtenerPerfil           → etapa 2 (window.kiosquito.acceso.perfil)
 *
 * Con `npm run build:demo` (y solo así) devuelven los datos de demostración de demo.ts.
 */
import type { Rol } from '../../shared/contratos';
import type { MovimientoRegistro, Producto, ResumenVenta } from '../../shared/modelos';

/** Constante resuelta al compilar: en la compilación normal es false y la rama demo desaparece. */
export const DATOS_DEMO = import.meta.env.VITE_DATOS_DEMO === '1';

export async function listarProductos(): Promise<Producto[]> {
  if (DATOS_DEMO) return (await import('./demo')).PRODUCTOS_DEMO;
  return [];
}

export async function listarMovimientosDelDia(): Promise<MovimientoRegistro[]> {
  if (DATOS_DEMO) return (await import('./demo')).MOVIMIENTOS_DEMO;
  return [];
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

export interface Perfil {
  comercio: string | null;
  rol: Rol | null;
}

export async function obtenerPerfil(): Promise<Perfil> {
  return { comercio: null, rol: null };
}
