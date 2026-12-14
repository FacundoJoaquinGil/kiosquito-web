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
] as const;

export type Canal = (typeof CANALES)[number];
