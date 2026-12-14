import type { Manejadores } from '../../ipc/procesador';
import type { ServicioComercio } from './servicio';

type Canales = 'comercio:estado' | 'comercio:configurar' | 'comercio:obtener' | 'comercio:actualizar';

export function manejadoresComercio(servicio: ServicioComercio): Pick<Manejadores, Canales> {
  return {
    'comercio:estado': () => servicio.estado(),
    'comercio:configurar': (entrada) => servicio.configurar(entrada),
    'comercio:obtener': () => servicio.obtener(),
    'comercio:actualizar': (entrada) => servicio.actualizar(entrada),
  };
}
