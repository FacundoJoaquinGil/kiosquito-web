import { useMemo, useState } from 'react';

import type { Producto } from '../../../shared/modelos';
import type { Categoria } from '../../../shared/modelos';
import { listarProductos } from '../../api/fuentes';
import { llamar } from '../../api/llamar';
import { useDatos } from '../../api/useDatos';
import { paginaValida, paginar, totalDePaginas } from '../../ui/calculoPaginas';
import { coincide } from '../../ui/texto';
import { esStockBajo, estaSinStock, necesitaReposicion } from './estadoStock';

export const FILTROS_STOCK = ['Todos', 'Stock bajo', 'Sin stock', 'Reposición', 'Dados de baja'] as const;
export type FiltroStock = (typeof FILTROS_STOCK)[number];

export const PRODUCTOS_POR_PAGINA = 10;

function pasaFiltro(producto: Producto, filtro: FiltroStock): boolean {
  switch (filtro) {
    case 'Stock bajo':
      return !producto.eliminado && esStockBajo(producto);
    case 'Sin stock':
      return !producto.eliminado && estaSinStock(producto);
    case 'Reposición':
      return necesitaReposicion(producto);
    case 'Dados de baja':
      return producto.eliminado;
    case 'Todos':
      return !producto.eliminado;
  }
}

const listarCategorias = () => llamar(window.kiosquito.categorias.listar());

export interface ProductoSeleccionado {
  producto: Producto;
  desdeReposicion: boolean;
}

export function useStock() {
  const { datos: productos, cargando, error, recargar } = useDatos<Producto[]>(listarProductos, []);
  const categorias = useDatos<Categoria[]>(listarCategorias, []);
  const vigentes = useMemo(() => productos.filter((p) => !p.eliminado), [productos]);
  const [busqueda, setBusquedaInterna] = useState('');
  const [filtro, setFiltroInterno] = useState<FiltroStock>('Todos');
  const [pagina, setPagina] = useState(1);
  const [formulario, setFormulario] = useState<null | { producto?: Producto }>(null);
  const [viendoCategorias, setViendoCategorias] = useState(false);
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
    error,
    recargar,
    productos,
    vigentes,
    categorias: categorias.datos,
    recargarCategorias: categorias.recargar,
    productosPagina: paginar(filtrados, paginaActual, PRODUCTOS_POR_PAGINA),
    totalFiltrados: filtrados.length,
    desde,
    hasta: Math.min(paginaActual * PRODUCTOS_POR_PAGINA, filtrados.length),
    resumen: {
      total: vigentes.length,
      stockBajo: vigentes.filter(esStockBajo).length,
      sinStock: vigentes.filter(estaSinStock).length,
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
    formulario,
    setFormulario,
    viendoCategorias,
    setViendoCategorias,
    seleccionado,
    setSeleccionado,
  };
}
