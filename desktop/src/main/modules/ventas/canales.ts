import type { Manejadores } from '../../ipc/procesador';
import { rolDe } from '../productos/canales';
import type { ServicioVentas } from './servicio';

type Canales = 'ventas:registrar' | 'ventas:listar' | 'ventas:obtener' | 'ventas:resumenDelDia' | 'registro:delDia';

export function manejadoresVentas(servicio: ServicioVentas): Pick<Manejadores, Canales> {
  return {
    'ventas:registrar': (entrada, contexto) => servicio.registrar(entrada, rolDe(contexto)),
    'ventas:listar': (entrada, contexto) => servicio.listar(entrada, rolDe(contexto)),
    'ventas:obtener': (entrada, contexto) => servicio.obtener(entrada.id, rolDe(contexto)),
    'ventas:resumenDelDia': () => servicio.resumenDelDia(),
    'registro:delDia': () => servicio.registroDelDia(),
  };
}
