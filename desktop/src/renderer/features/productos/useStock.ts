import { useMemo, useState } from 'react';

import type { Producto } from '../../../shared/modelos';
import { listarProductos } from '../../api/fuentes';
import { useDatos } from '../../api/useDatos';
import { paginaValida, paginar, totalDePaginas } from '../../ui/calculoPaginas';
import { coincide } from '../../ui/texto';
import { esStockBajo, estaSinStock, necesitaReposicion } from './estadoStock';

export const FILTROS_STOCK = ['Todos', 'Stock bajo', 'Sin stock', 'Reposición'] as const;
export type FiltroStock = (typeof FILTROS_STOCK)[number];

export const PRODUCTOS_POR_PAGINA = 10;

function pasaFiltro(producto: Producto, filtro: FiltroStock): boolean {
  switch (filtro) {
    case 'Stock bajo':
      return esStockBajo(producto);
    case 'Sin stock':
      return estaSinStock(producto);
    case 'Reposición':
      return necesitaReposicion(producto);
    case 'Todos':
      return true;
  }
}

export interface ProductoSeleccionado {
  producto: Producto;
  desdeReposicion: boolean;
}

export function useStock() {
  const { datos: productos, cargando } = useDatos<Producto[]>(listarProductos, []);
  const [busqueda, setBusquedaInterna] = useState('');
  const [filtro, setFiltroInterno] = useState<FiltroStock>('Todos');
  const [pagina, setPagina] = useState(1);
  const [creando, setCreando] = useState(false);
  const [seleccionado, setSeleccionado] = useState<ProductoSeleccionado | null>(null);

  const filtrados = useMemo(
    () => productos.filter((p) => pasaFiltro(p, filtro) && coincide(busqueda, p.nombre, p.codigo, p.categoria)),
    [productos, busqueda, filtro],
  );

  const totalPaginas = totalDePaginas(filtrados.length, PRODUCTOS_POR_PAGINA);
  // La página se corrige al dibujar, sin efectos: si la lista se achicó, se muestra la última que existe.
  const paginaActual = paginaValida(pagina, totalPaginas);
  const desde = filtrados.length === 0 ? 0 : (paginaActual - 1) * PRODUCTOS_POR_PAGINA + 1;

  return {
    cargando,
    productos,
    productosPagina: paginar(filtrados, paginaActual, PRODUCTOS_POR_PAGINA),
    totalFiltrados: filtrados.length,
    desde,
    hasta: Math.min(paginaActual * PRODUCTOS_POR_PAGINA, filtrados.length),
    resumen: {
      total: productos.length,
      stockBajo: productos.filter(esStockBajo).length,
      sinStock: productos.filter(estaSinStock).length,
    },
    busqueda,
    // Cambiar la búsqueda o el filtro vuelve a la primera página.
    setBusqueda: (valor: string) => {
      setBusquedaInterna(valor);
      setPagina(1);
    },
    filtro,
    setFiltro: (valor: FiltroStock) => {
      setFiltroInterno(valor);
      setPagina(1);
    },
    paginaActual,
    totalPaginas,
    setPagina,
    creando,
    setCreando,
    seleccionado,
    setSeleccionado,
  };
}
