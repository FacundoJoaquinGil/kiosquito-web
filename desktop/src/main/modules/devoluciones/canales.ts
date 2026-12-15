import type { Manejadores } from '../../ipc/procesador';
import { rolDe } from '../productos/canales';
import type { ServicioDevoluciones } from './servicio';

type Canales = 'devoluciones:registrar' | 'devoluciones:marcarEntregado' | 'devoluciones:listar';

export function manejadoresDevoluciones(servicio: ServicioDevoluciones): Pick<Manejadores, Canales> {
  return {
    'devoluciones:registrar': (entrada, contexto) => servicio.registrar(entrada, rolDe(contexto)),
    'devoluciones:marcarEntregado': (entrada, contexto) => servicio.marcarEntregado(entrada.devolucionId, rolDe(contexto)),
    'devoluciones:listar': (entrada) => servicio.listar(entrada),
  };
}
