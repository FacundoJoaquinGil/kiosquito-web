import type { Manejadores } from '../../ipc/procesador';
import { rolDe } from '../productos/canales';
import type { ServicioDevoluciones } from './servicio';

type Canales = 'devoluciones:registrar' | 'devoluciones:marcarEntregado';

export function manejadoresDevoluciones(servicio: ServicioDevoluciones): Pick<Manejadores, Canales> {
  return {
    'devoluciones:registrar': (entrada, contexto) => servicio.registrar(entrada, rolDe(contexto)),
    'devoluciones:marcarEntregado': (entrada) => servicio.marcarEntregado(entrada.devolucionId),
  };
}
