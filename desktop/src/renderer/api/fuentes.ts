/**
 * Fuentes de datos de la interfaz.
 *
 * Etapa 1: la interfaz está migrada pero los servicios comerciales todavía no existen,
 * así que no hay productos, ventas ni movimientos: estas funciones devuelven listas vacías.
 * Nunca devuelven datos inventados. Cada etapa reemplaza su función por la llamada real:
 *
 *   listarProductos         → etapa 3 (window.kiosquito.productos.listar)
 *   listarMovimientosDelDia → etapas 4 y 5 (caja y ventas)
 *   listarUltimasVentas     → etapa 5 (window.kiosquito.ventas.ultimas)
 *   resumenDelDia           → etapa 7 (window.kiosquito.reportes.resumenDelDia)
 *   obtenerPerfil           → etapa 2 (window.kiosquito.acceso.perfil)
 */
import type { MovimientoRegistro, Producto, ResumenVenta } from '../../shared/modelos';
import type { Rol } from '../../shared/contratos';

export async function listarProductos(): Promise<Producto[]> {
  return [];
}

export async function listarMovimientosDelDia(): Promise<MovimientoRegistro[]> {
  return [];
}

export async function listarUltimasVentas(_limite: number): Promise<ResumenVenta[]> {
  return [];
}

export interface ResumenDelDia {
  totalVendidoCentavos: number;
  cantidadVentas: number;
}

export async function resumenDelDia(): Promise<ResumenDelDia> {
  return { totalVendidoCentavos: 0, cantidadVentas: 0 };
}

export interface Perfil {
  comercio: string | null;
  rol: Rol | null;
}

export async function obtenerPerfil(): Promise<Perfil> {
  return { comercio: null, rol: null };
}
