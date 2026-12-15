/** Períodos rápidos para las estadísticas, en días locales AAAA-MM-DD (pura, sin React). */

export const PERIODOS = ['Hoy', 'Ayer', 'Últimos 7 días', 'Este mes', 'Mes anterior'] as const;
export type Periodo = (typeof PERIODOS)[number];

function texto(fecha: Date): string {
  return `${fecha.getFullYear()}-${String(fecha.getMonth() + 1).padStart(2, '0')}-${String(fecha.getDate()).padStart(2, '0')}`;
}

export function rangoDePeriodo(periodo: Periodo, hoy: Date = new Date()): { desde: string; hasta: string } {
  const anio = hoy.getFullYear();
  const mes = hoy.getMonth();
  const dia = hoy.getDate();
  switch (periodo) {
    case 'Hoy':
      return { desde: texto(hoy), hasta: texto(hoy) };
    case 'Ayer': {
      const ayer = new Date(anio, mes, dia - 1);
      return { desde: texto(ayer), hasta: texto(ayer) };
    }
    case 'Últimos 7 días':
      return { desde: texto(new Date(anio, mes, dia - 6)), hasta: texto(hoy) };
    case 'Este mes':
      return { desde: texto(new Date(anio, mes, 1)), hasta: texto(hoy) };
    case 'Mes anterior':
      return { desde: texto(new Date(anio, mes - 1, 1)), hasta: texto(new Date(anio, mes, 0)) };
  }
}

/** "lun 14/12" para la tabla de ventas por día. */
export function diaCorto(fecha: string): string {
  const [anio, mes, dia] = fecha.split('-').map(Number) as [number, number, number];
  const valor = new Date(anio, mes - 1, dia);
  const semana = valor.toLocaleDateString('es-AR', { weekday: 'short' }).replace('.', '');
  return `${semana} ${String(dia).padStart(2, '0')}/${String(mes).padStart(2, '0')}`;
}
