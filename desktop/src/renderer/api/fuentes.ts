/**
 * Fuentes de datos de la interfaz: cada función llama a su servicio por IPC.
 *
 *   listarProductos         → productos:listar (etapa 3)
 *   listarMovimientosDelDia → registro:delDia: ventas y caja de hoy (etapas 4 y 5)
 *   listarUltimasVentas     → ventas:listar (etapa 5)
 *   resumenDelDia           → ventas:resumenDelDia (etapa 5)
 *
 * Con `npm run build:demo` (y solo así), antes de la primera consulta se cargan datos de
 * ejemplo en la base a través de los mismos servicios (productos, caja y ventas): la app
 * muestra siempre datos guardados de verdad, nunca listas inventadas.
 */
import type { MovimientoRegistro, Producto, ResumenDelDia, ResumenVenta } from '../../shared/modelos';
import { llamar } from './llamar';

/** Constante resuelta al compilar: en la compilación normal es false y la rama demo desaparece. */
export const DATOS_DEMO = import.meta.env.VITE_DATOS_DEMO === '1';

async function preparar(): Promise<void> {
  if (DATOS_DEMO) await (await import('./demo')).prepararDemo();
}

/** Todos los productos, incluidos inactivos y dados de baja (cada pantalla filtra lo suyo). */
export async function listarProductos(): Promise<Producto[]> {
  await preparar();
  return llamar(window.kiosquito.productos.listar());
}

/** Ventas e ingresos/egresos de caja de hoy, del más nuevo al más viejo. */
export async function listarMovimientosDelDia(): Promise<MovimientoRegistro[]> {
  await preparar();
  return llamar(window.kiosquito.registro.delDia());
}

export async function listarUltimasVentas(limite: number): Promise<ResumenVenta[]> {
  await preparar();
  return (await llamar(window.kiosquito.ventas.listar({ limite }))).ventas;
}

export async function resumenDelDia(): Promise<ResumenDelDia> {
  await preparar();
  return llamar(window.kiosquito.ventas.resumenDelDia());
}
