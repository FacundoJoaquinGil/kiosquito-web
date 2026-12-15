import type { EstadoRespaldo, TipoRespaldo } from '../../../shared/modelos';

export function tamanoLegible(bytes: number | null): string {
  if (bytes === null) return '—';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  if (bytes < 1024 ** 3) return `${(bytes / 1024 ** 2).toLocaleString('es-AR', { maximumFractionDigits: 1 })} MB`;
  return `${(bytes / 1024 ** 3).toLocaleString('es-AR', { maximumFractionDigits: 1 })} GB`;
}

/** "hace 5 min", "hace 3 h", "hace 2 días". */
export function haceCuanto(fechaIso: string, ahora = Date.now()): string {
  const minutos = Math.max(0, Math.round((ahora - new Date(fechaIso).getTime()) / 60_000));
  if (minutos < 1) return 'recién';
  if (minutos < 60) return `hace ${minutos} min`;
  const horas = Math.round(minutos / 60);
  if (horas < 24) return `hace ${horas} h`;
  const dias = Math.round(horas / 24);
  return dias === 1 ? 'hace 1 día' : `hace ${dias} días`;
}

export const NOMBRES_TIPO: Record<TipoRespaldo, string> = {
  MANUAL: 'Manual',
  AUTOMATICO: 'Automática',
  PREVIO_RESTAURACION: 'Antes de restaurar',
  PREVIO_ACTUALIZACION: 'Antes de actualizar',
};

export const NOMBRES_ESTADO: Record<EstadoRespaldo, string> = {
  EN_CURSO: 'En curso',
  OK: 'Guardada',
  PENDIENTE: 'Pendiente',
  ERROR: 'Falló',
  ROTADO: 'Reemplazada',
};

/** Días sin copia a partir de los cuales Inicio avisa al propietario. */
export const DIAS_SIN_COPIA_AVISO = 3;
