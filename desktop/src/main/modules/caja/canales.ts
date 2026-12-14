import type { Manejadores } from '../../ipc/procesador';
import { rolDe } from '../productos/canales';
import type { ServicioCaja } from './servicio';

type Canales =
  | 'caja:estado'
  | 'caja:abrir'
  | 'caja:registrar'
  | 'caja:cerrar'
  | 'caja:movimientos'
  | 'caja:historial'
  | 'caja:movimientosDelDia';

export function manejadoresCaja(servicio: ServicioCaja): Pick<Manejadores, Canales> {
  return {
    'caja:estado': () => servicio.estado(),
    'caja:abrir': (entrada, contexto) => servicio.abrir(entrada, rolDe(contexto)),
    'caja:registrar': (entrada, contexto) => servicio.registrar(entrada, rolDe(contexto)),
    'caja:cerrar': (entrada, contexto) => servicio.cerrar(entrada, rolDe(contexto)),
    'caja:movimientos': (entrada, contexto) => servicio.movimientos(entrada, rolDe(contexto)),
    'caja:historial': (entrada) => servicio.historial(entrada),
    'caja:movimientosDelDia': () => servicio.movimientosDelDia(),
  };
}
