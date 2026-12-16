import type { Manejadores } from '../../ipc/procesador';
import type { ServicioMedicion } from './servicio';

type CanalesMedicion = 'medicion:estado' | 'medicion:registrar' | 'medicion:cargarProductos' | 'medicion:simularJornada' | 'medicion:abrirCarpeta';

/** `manejadores` es el mapa completo: las herramientas usan los mismos caminos que la interfaz. */
export function manejadoresMedicion(servicio: ServicioMedicion, manejadores: () => Manejadores): Pick<Manejadores, CanalesMedicion> {
  return {
    'medicion:estado': () => servicio.estado(),
    'medicion:registrar': (entrada) => {
      servicio.anotar(`interfaz:${entrada.operacion}`, entrada.ms);
      return null;
    },
    'medicion:cargarProductos': (entrada) => servicio.cargarProductos(entrada.cantidad, manejadores()),
    'medicion:simularJornada': (entrada) => servicio.simularJornada(entrada.ventas, manejadores()),
    'medicion:abrirCarpeta': () => servicio.abrirCarpeta(),
  };
}
