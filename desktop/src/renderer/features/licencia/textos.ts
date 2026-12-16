import type { EstadoLicencia } from '../../../shared/modelos';

/** Una frase para el comerciante sobre el estado de la licencia. */
export function textoDeModo(licencia: EstadoLicencia): string {
  switch (licencia.modo) {
    case 'ACTIVA':
      return `Licencia activa${licencia.edicion === 'PREMIUM' ? ' (Premium)' : ''} a nombre de ${licencia.titular ?? '—'}.`;
    case 'PRUEBA':
      return licencia.diasRestantes === 1 ? 'Prueba gratis: queda 1 día.' : `Prueba gratis: quedan ${licencia.diasRestantes} días.`;
    case 'PRUEBA_VENCIDA':
      return 'Terminó la prueba gratis.';
    case 'BAJA':
      return `La licencia de esta PC fue dada de baja${licencia.motivoBaja ? ` (${licencia.motivoBaja})` : ''}.`;
    case 'OTRA_PC':
      return 'La licencia guardada es de otra computadora. Cada licencia sirve para una sola PC.';
    case 'MEDICION':
      return licencia.puedeOperar
        ? `Compilación de medición: no distribuir. Funciona ${licencia.diasRestantes === 1 ? '1 día más' : `${licencia.diasRestantes} días más`}.`
        : 'Venció la compilación de medición.';
    case 'SIN_HUELLA':
      return 'No se pudieron leer los datos de esta computadora para verificar la licencia.';
    default:
      return 'Esta computadora no tiene una licencia activa.';
  }
}
