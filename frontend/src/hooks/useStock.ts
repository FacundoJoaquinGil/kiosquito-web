import { useEffect, useState } from "react";

import { PRODUCTOS_MOCK } from "../mocks/productosMock";
import type { Producto } from "../types/producto";
import type { FiltroStock } from "../types/filtroStock";

import {
  estaPorVencer,
  necesitaReposicion,
  estaSinStock,
  esStockBajo,
} from "../utils/stockUtils";

const PRODUCTOS_POR_PAGINA = 10;

interface ProductoSeleccionado {
  producto: Producto;
  desdeReposicion: boolean;
}

const useStock = () => {
  const [busqueda, setBusqueda] = useState("");
  const [filtroActivo, setFiltroActivo] =
    useState<FiltroStock>("Todos");

  const [paginaActual, setPaginaActual] = useState(1);

  // ======================================================
  // CARGA DE PRODUCTOS
  // ======================================================

  const [cargandoProductos, setCargandoProductos] =
    useState(true);

  // ======================================================
  // MODALES
  // ======================================================

  const [mostrarNuevoProducto, setMostrarNuevoProducto] =
    useState(false);

  const [productoSeleccionado, setProductoSeleccionado] =
    useState<ProductoSeleccionado | null>(null);

  const productos: Producto[] = PRODUCTOS_MOCK;

  // ======================================================
  // SIMULACIÓN DE CARGA
  // ======================================================

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      setCargandoProductos(false);
    }, 600);

    return () => {
      window.clearTimeout(timeout);
    };
  }, []);

  // ======================================================
  // ESTADÍSTICAS
  // ======================================================

  const totalProductos = productos.length;

  const stockBajo = productos.filter(
    (producto) => esStockBajo(producto)
  ).length;

  const sinStock = productos.filter(
    (producto) => estaSinStock(producto)
  ).length;

  const porVencer = productos.filter(
    (producto) => estaPorVencer(producto.fechaVencimiento)
  ).length;

  const reposicion = productos.filter(
    (producto) => necesitaReposicion(producto)
  ).length;

  // ======================================================
  // FILTRADO
  // ======================================================

  const productosFiltrados = productos.filter((producto) => {
    const texto = busqueda.toLowerCase().trim();

    const coincideBusqueda =
      producto.nombre.toLowerCase().includes(texto) ||
      producto.codigo.toLowerCase().includes(texto) ||
      producto.marca.toLowerCase().includes(texto);

    if (!coincideBusqueda) {
      return false;
    }

    switch (filtroActivo) {
      case "Bajo":
        return esStockBajo(producto);

      case "Sin stock":
        return estaSinStock(producto);

      case "Reposición":
        return necesitaReposicion(producto);

      case "Por vencer":
        return estaPorVencer(
          producto.fechaVencimiento
        );

      case "Todos":
      default:
        return true;
    }
  });

  // ======================================================
  // PAGINACIÓN
  // ======================================================

  const totalProductosFiltrados =
    productosFiltrados.length;

  const totalPaginas = Math.ceil(
    totalProductosFiltrados /
      PRODUCTOS_POR_PAGINA
  );

  const indiceInicial =
    (paginaActual - 1) *
    PRODUCTOS_POR_PAGINA;

  const productosPagina =
    productosFiltrados.slice(
      indiceInicial,
      indiceInicial + PRODUCTOS_POR_PAGINA
    );

  const desde =
    totalProductosFiltrados === 0
      ? 0
      : indiceInicial + 1;

  const hasta = Math.min(
    indiceInicial + PRODUCTOS_POR_PAGINA,
    totalProductosFiltrados
  );

  // ======================================================
  // DETALLE DE PRODUCTO
  // ======================================================

  const abrirDetalleProducto = (
    producto: Producto,
    desdeReposicion = false
  ) => {
    setProductoSeleccionado({
      producto,
      desdeReposicion,
    });
  };

  const cerrarDetalleProducto = () => {
    setProductoSeleccionado(null);
  };

  // ======================================================
  // EFECTOS DE PAGINACIÓN
  // ======================================================

  // Cuando cambia búsqueda o filtro,
  // volvemos a la primera página.
  useEffect(() => {
    setPaginaActual(1);
  }, [busqueda, filtroActivo]);

  // Si después de filtrar desaparece la página actual,
  // volvemos a la última página disponible.
  useEffect(() => {
    if (
      totalPaginas > 0 &&
      paginaActual > totalPaginas
    ) {
      setPaginaActual(totalPaginas);
    }
  }, [paginaActual, totalPaginas]);

  // ======================================================
  // RETURN
  // ======================================================

  return {
    // Productos
    productos,
    productosPagina,
    productosFiltrados,
    cargandoProductos,

    // Búsqueda
    busqueda,
    setBusqueda,

    // Filtros
    filtroActivo,
    setFiltroActivo,

    // Estadísticas
    totalProductos,
    stockBajo,
    sinStock,
    porVencer,
    reposicion,

    // Paginación
    paginaActual,
    setPaginaActual,
    totalProductosFiltrados,
    totalPaginas,
    desde,
    hasta,

    // Modal nuevo producto
    mostrarNuevoProducto,
    setMostrarNuevoProducto,

    // Detalle de producto
    productoSeleccionado,
    abrirDetalleProducto,
    cerrarDetalleProducto,
  };
};

export default useStock;