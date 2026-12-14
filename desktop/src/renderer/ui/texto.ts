/** Normaliza texto para búsquedas: minúsculas y sin acentos ("Limón" encuentra "limon"). */
export function normalizar(texto: string): string {
  return texto.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
}

export function coincide(busqueda: string, ...campos: Array<string | null | undefined>): boolean {
  const buscado = normalizar(busqueda);
  if (buscado === '') return true;
  return campos.some((campo) => campo != null && normalizar(campo).includes(buscado));
}

const FORMATO_HORA = new Intl.DateTimeFormat('es-AR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

/** "14:32" (24 horas) a partir de una fecha ISO, en la hora local del equipo. */
export function horaCorta(fechaIso: string): string {
  return FORMATO_HORA.format(new Date(fechaIso));
}
