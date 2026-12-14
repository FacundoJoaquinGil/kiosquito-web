import type { Manejadores } from '../../ipc/procesador';
import type { ServicioProductos } from './servicio';

type Canales =
  | 'categorias:listar'
  | 'categorias:crear'
  | 'categorias:renombrar'
  | 'categorias:eliminar'
  | 'productos:listar'
  | 'productos:crear'
  | 'productos:actualizar'
  | 'productos:eliminar'
  | 'productos:restaurar';

/** El procesador ya exigió la sesión: en canales no públicos el rol nunca es null. */
function rolDe(contexto: { rol: 'OWNER' | 'EMPLOYEE' | null }): 'OWNER' | 'EMPLOYEE' {
  if (contexto.rol === null) throw new Error('Canal sin sesión');
  return contexto.rol;
}

export function manejadoresProductos(servicio: ServicioProductos): Pick<Manejadores, Canales> {
  return {
    'categorias:listar': () => servicio.categorias(),
    'categorias:crear': (entrada) => servicio.crearCategoria(entrada.nombre),
    'categorias:renombrar': (entrada) => servicio.renombrarCategoria(entrada.id, entrada.nombre),
    'categorias:eliminar': (entrada) => servicio.eliminarCategoria(entrada.id),
    'productos:listar': () => servicio.listar(),
    'productos:crear': (entrada, contexto) => servicio.crear(entrada, rolDe(contexto)),
    'productos:actualizar': (entrada) => servicio.actualizar(entrada),
    'productos:eliminar': (entrada) => servicio.eliminar(entrada.id),
    'productos:restaurar': (entrada) => servicio.restaurar(entrada.id),
  };
}

export { rolDe };
