/**
 * Lista de canales IPC disponibles.
 *
 * Este archivo no importa nada: el preload lo usa para construir `window.kiosquito`
 * y debe quedar lo más liviano posible (corre en cada ventana, en un sandbox).
 * Convención de nombres: "<modulo>:<accion>".
 */
export const CANALES = [
  'sistema:info',
  'comercio:estado',
  'comercio:configurar',
  'comercio:obtener',
  'comercio:actualizar',
  'acceso:perfil',
  'acceso:iniciarSesion',
  'acceso:cerrarSesion',
  'acceso:cambiarContrasena',
  'acceso:recuperar',
  'acceso:nuevoCodigo',
  'categorias:listar',
  'categorias:crear',
  'categorias:renombrar',
  'categorias:eliminar',
  'productos:listar',
  'productos:crear',
  'productos:actualizar',
  'productos:eliminar',
  'productos:restaurar',
  'stock:movimientos',
  'stock:ingresar',
  'stock:ajustar',
  'stock:corregir',
  'caja:estado',
  'caja:abrir',
  'caja:registrar',
  'caja:cerrar',
  'caja:movimientos',
  'caja:historial',
  'caja:movimientosDelDia',
  'ventas:registrar',
  'ventas:listar',
  'ventas:obtener',
  'ventas:resumenDelDia',
  'registro:delDia',
  'devoluciones:registrar',
  'devoluciones:marcarEntregado',
  'devoluciones:listar',
  'reportes:periodo',
] as const;

export type Canal = (typeof CANALES)[number];
