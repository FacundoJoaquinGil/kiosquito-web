import type { Manejadores } from '../../ipc/procesador';
import type { ServicioRespaldos } from './servicio';

type CanalesRespaldos =
  | 'respaldos:estado'
  | 'respaldos:configurar'
  | 'respaldos:elegirCarpeta'
  | 'respaldos:ajustar'
  | 'respaldos:crear'
  | 'respaldos:cambiarContrasena'
  | 'respaldos:nuevaClave'
  | 'respaldos:elegirArchivo'
  | 'respaldos:restaurar'
  | 'sistema:disco';

export function manejadoresRespaldos(servicio: ServicioRespaldos): Pick<Manejadores, CanalesRespaldos> {
  return {
    'respaldos:estado': () => servicio.estado(),
    'respaldos:configurar': (entrada) => servicio.configurar(entrada),
    'respaldos:elegirCarpeta': () => servicio.elegirCarpeta(),
    'respaldos:ajustar': (entrada) => servicio.ajustar(entrada),
    'respaldos:crear': () => servicio.crear(),
    'respaldos:cambiarContrasena': (entrada) => servicio.cambiarContrasena(entrada),
    'respaldos:nuevaClave': (entrada) => servicio.nuevaClave(entrada),
    'respaldos:elegirArchivo': (_entrada, contexto) => servicio.elegirArchivo(contexto),
    'respaldos:restaurar': (entrada, contexto) => servicio.restaurar(entrada, contexto),
    // Medición fresca: la interfaz la pide al abrir y cada pocos minutos, o al tocar «Volver a revisar».
    'sistema:disco': () => servicio.disco(true),
  };
}
