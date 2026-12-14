import type { Manejadores } from '../../ipc/procesador';
import type { ServicioAcceso } from './servicio';

type Canales =
  | 'acceso:perfil'
  | 'acceso:iniciarSesion'
  | 'acceso:cerrarSesion'
  | 'acceso:cambiarContrasena'
  | 'acceso:recuperar'
  | 'acceso:nuevoCodigo';

export function manejadoresAcceso(servicio: ServicioAcceso): Pick<Manejadores, Canales> {
  return {
    'acceso:perfil': () => servicio.perfil(),
    'acceso:iniciarSesion': (entrada) => servicio.iniciarSesion(entrada),
    'acceso:cerrarSesion': () => servicio.cerrarSesion(),
    'acceso:cambiarContrasena': (entrada) => servicio.cambiarContrasena(entrada),
    'acceso:recuperar': (entrada) => servicio.recuperar(entrada),
    'acceso:nuevoCodigo': (entrada) => servicio.nuevoCodigo(entrada),
  };
}
