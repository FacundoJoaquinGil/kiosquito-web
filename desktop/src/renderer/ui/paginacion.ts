/** Utilidades de paginación (puras, sin React). */

export function totalDePaginas(cantidad: number, porPagina: number): number {
  return Math.max(1, Math.ceil(cantidad / porPagina));
}

/** Página válida: si la lista se achicó, vuelve a la última que existe. */
export function paginaValida(pagina: number, totalPaginas: number): number {
  return Math.min(Math.max(1, pagina), totalPaginas);
}

export function paginar<T>(lista: readonly T[], pagina: number, porPagina: number): T[] {
  const inicio = (pagina - 1) * porPagina;
  return lista.slice(inicio, inicio + porPagina);
}

/** Números de página a mostrar, con "..." para los saltos: 1 … 4 5 6 … 20 */
export function obtenerPaginasVisibles(paginaActual: number, totalPaginas: number): Array<number | '...'> {
  if (totalPaginas <= 7) return Array.from({ length: totalPaginas }, (_, i) => i + 1);

  const paginas: Array<number | '...'> = [1];
  if (paginaActual > 4) paginas.push('...');

  const inicio = Math.max(2, paginaActual - 1);
  const fin = Math.min(totalPaginas - 1, paginaActual + 1);
  for (let i = inicio; i <= fin; i++) paginas.push(i);

  if (paginaActual < totalPaginas - 3) paginas.push('...');
  paginas.push(totalPaginas);
  return paginas;
}
