import type { Manejadores } from '../../ipc/procesador';
import type { ServicioActualizaciones } from './servicio';

export function manejadoresActualizaciones(
  servicio: ServicioActualizaciones,
): Pick<Manejadores, 'actualizaciones:estado' | 'actualizaciones:buscar' | 'actualizaciones:descargar' | 'actualizaciones:instalar'> {
  return {
    'actualizaciones:estado': () => servicio.estado(),
    'actualizaciones:buscar': () => servicio.buscar(false),
    'actualizaciones:descargar': () => servicio.descargar(),
    'actualizaciones:instalar': () => servicio.instalar(),
  };
}
