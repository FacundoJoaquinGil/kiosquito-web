import type { Manejadores } from '../../ipc/procesador';
import type { ServicioSistema } from './servicio';

/** Manejadores IPC del módulo sistema. Solo traducen la llamada al servicio. */
export function manejadoresSistema(servicio: ServicioSistema): Pick<Manejadores, 'sistema:info'> {
  return {
    'sistema:info': () => servicio.info(),
  };
}
