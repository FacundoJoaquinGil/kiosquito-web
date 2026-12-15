import type { Manejadores } from '../../ipc/procesador';
import type { ServicioLicencia } from './servicio';

export function manejadoresLicencia(
  servicio: ServicioLicencia,
): Pick<Manejadores, 'licencia:estado' | 'licencia:activar' | 'licencia:probar' | 'licencia:revisar'> {
  return {
    'licencia:estado': () => servicio.estado(),
    'licencia:activar': (entrada, contexto) => servicio.activar(entrada.clave, contexto),
    'licencia:probar': (entrada, contexto) => servicio.probar(entrada.email, contexto),
    'licencia:revisar': () => servicio.revisar(false),
  };
}
