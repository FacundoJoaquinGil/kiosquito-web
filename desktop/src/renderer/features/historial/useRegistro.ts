import { useMemo, useState } from 'react';

import type { MovimientoRegistro } from '../../../shared/modelos';
import { listarMovimientosDelDia } from '../../api/fuentes';
import { useDatos } from '../../api/useDatos';
import { paginaValida, paginar, totalDePaginas } from '../../ui/calculoPaginas';
import { coincide } from '../../ui/texto';

export const FILTROS_REGISTRO = ['Todos', 'Ventas', 'Devoluciones', 'Ingresos', 'Egresos'] as const;
export type FiltroRegistro = (typeof FILTROS_REGISTRO)[number];

const POR_PAGINA = 10;

const TIPO_DE_FILTRO = { Ventas: 'VENTA', Devoluciones: 'DEVOLUCION', Ingresos: 'INGRESO', Egresos: 'EGRESO' } as const;

export function useRegistro() {
  const { datos: movimientos, cargando, recargar } = useDatos<MovimientoRegistro[]>(listarMovimientosDelDia, []);
  const [busqueda, setBusquedaInterna] = useState('');
  const [filtro, setFiltroInterno] = useState<FiltroRegistro>('Todos');
  const [pagina, setPagina] = useState(1);

  const filtrados = useMemo(
    () =>
      movimientos.filter(
        (m) => (filtro === 'Todos' || m.tipo === TIPO_DE_FILTRO[filtro]) && coincide(busqueda, m.descripcion, m.detalle),
      ),
    [movimientos, busqueda, filtro],
  );

  const totalPaginas = totalDePaginas(filtrados.length, POR_PAGINA);
  const paginaActual = paginaValida(pagina, totalPaginas);

  return {
    cargando,
    recargar,
    sinMovimientos: movimientos.length === 0,
    movimientos: paginar(filtrados, paginaActual, POR_PAGINA),
    busqueda,
    setBusqueda: (valor: string) => {
      setBusquedaInterna(valor);
      setPagina(1);
    },
    filtro,
    setFiltro: (valor: FiltroRegistro) => {
      setFiltroInterno(valor);
      setPagina(1);
    },
    paginaActual,
    totalPaginas,
    setPagina,
  };
}
