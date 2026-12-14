/** Normaliza texto para búsquedas: minúsculas y sin acentos ("Limón" encuentra "limon"). */
export function normalizar(texto: string): string {
  return texto.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
}

export function coincide(busqueda: string, ...campos: Array<string | null | undefined>): boolean {
  const buscado = normalizar(busqueda);
  if (buscado === '') return true;
  return campos.some((campo) => campo != null && normalizar(campo).includes(buscado));
}

/** "14:32" a partir de una fecha ISO, en la hora local del equipo. */
export function horaCorta(fechaIso: string): string {
  return new Date(fechaIso).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' });
}
