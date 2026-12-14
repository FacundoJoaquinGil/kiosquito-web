import type { Manejadores } from '../../ipc/procesador';
import { rolDe } from '../productos/canales';
import type { ServicioStock } from './servicio';

type Canales = 'stock:movimientos' | 'stock:ingresar' | 'stock:ajustar' | 'stock:corregir';

export function manejadoresStock(servicio: ServicioStock): Pick<Manejadores, Canales> {
  return {
    'stock:movimientos': (entrada) => servicio.movimientos(entrada),
    'stock:ingresar': (entrada, contexto) => servicio.ingresar(entrada, rolDe(contexto)),
    'stock:ajustar': (entrada, contexto) => servicio.ajustar(entrada, rolDe(contexto)),
    'stock:corregir': (entrada, contexto) => servicio.corregir(entrada, rolDe(contexto)),
  };
}
