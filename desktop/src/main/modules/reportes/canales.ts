import type { Manejadores } from '../../ipc/procesador';
import type { ServicioReportes } from './servicio';

export function manejadoresReportes(servicio: ServicioReportes): Pick<Manejadores, 'reportes:periodo'> {
  return {
    'reportes:periodo': (entrada) => servicio.periodo(entrada),
  };
}
