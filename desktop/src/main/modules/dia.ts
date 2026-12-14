/** Límites del día local de la PC (00:00 a 24:00) en ISO-8601, para filtrar "lo de hoy". */
export function rangoDelDia(fecha: Date): { desde: string; hasta: string } {
  const inicio = new Date(fecha.getFullYear(), fecha.getMonth(), fecha.getDate());
  const fin = new Date(fecha.getFullYear(), fecha.getMonth(), fecha.getDate() + 1);
  return { desde: inicio.toISOString(), hasta: fin.toISOString() };
}
