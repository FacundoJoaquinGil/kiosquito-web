import "./Stock.css";
import type { Producto } from "../../types/producto";


import ModalDetalleProducto from "../../components/Stock/ModalDetalleProducto";
import StockHeader from "../../components/Stock/StockHeader";
import StockResumen from "../../components/Stock/StockResumen";
import StockBuscador from "../../components/Stock/StockBuscador";
import StockFiltros from "../../components/Stock/StockFiltros";
import TablaProductos from "../../components/Stock/TablaProductos";
import ProductosReposicion from "../../components/Stock/ProductosReposicion";
import ModalNuevoProducto from "../../components/Stock/ModalNuevoProducto";
import Paginacion from "../../components/Registro/Paginacion";

import useStock from "../../hooks/useStock";
import { useState } from "react";


const Stock = () => {
  const {
    productos,
    productosPagina,
    
    busqueda,
    setBusqueda,
    
    filtroActivo,
    setFiltroActivo,

    totalProductos,
    stockBajo,
    sinStock,
    porVencer,
    
    paginaActual,
    setPaginaActual,
    totalProductosFiltrados,
    totalPaginas,
    desde,
    hasta,
    
    mostrarNuevoProducto,
    setMostrarNuevoProducto,

    productoSeleccionado,
    abrirDetalleProducto,
    cerrarDetalleProducto,

    cargandoProductos
  } = useStock();
  

  return (
    <main className="stock-page">
      <StockHeader
        onNuevoProducto={() =>
          setMostrarNuevoProducto(true)
        }
      />

      <div className="stock-content">
        <StockResumen
          totalProductos={totalProductos}
          stockBajo={stockBajo}
          sinStock={sinStock}
          porVencer={porVencer}
        />

        <div className="stock-toolbar">
          <StockBuscador
            busqueda={busqueda}
            onBusquedaChange={setBusqueda}
          />

          <StockFiltros
            filtroActivo={filtroActivo}
            onFiltroChange={setFiltroActivo}
          />
        </div>

        {porVencer > 0 && (
          <div className="stock-alerta-vencimiento">
            <div className="stock-alerta-icono">
              ◫
            </div>

            <div className="stock-alerta-contenido">
              <strong>
                {porVencer === 1
                  ? "1 producto próximo a vencer"
                  : `${porVencer} productos próximos a vencer`}
              </strong>

              <p>
                Hay productos con vencimiento dentro
                de los próximos 15 días.
              </p>
            </div>

            <button
              type="button"
              className="stock-alerta-boton"
              onClick={() =>
                setFiltroActivo("Por vencer")
              }
            >
              Ver productos
              <span>→</span>
            </button>
          </div>
        )}

        <section className="stock-productos-section">
          <div className="stock-section-heading">
            <div>
              <h2>Productos registrados</h2>

              <span>
                Mostrando {desde}–{hasta} de{" "}
                {totalProductosFiltrados} productos
              </span>
            </div>
          </div>

          <TablaProductos
            productos={productosPagina}
            busqueda={busqueda}
            cargandoProductos={cargandoProductos}
            onLimpiarBusqueda={() => setBusqueda("")}
            onProductoClick={(producto) =>
              abrirDetalleProducto(producto)
            }
          />

          <Paginacion
            paginaActual={paginaActual}
            totalPaginas={totalPaginas}
            onCambiarPagina={setPaginaActual}
          />
        </section>

          <ProductosReposicion
            productos={productos}
            onVerTodos={() => setFiltroActivo("Reposición")}
            onProductoClick={(producto) =>
              abrirDetalleProducto(producto, true)
            }
          />
      </div>

      {mostrarNuevoProducto && (
        <ModalNuevoProducto
          onCerrar={() =>
            setMostrarNuevoProducto(false)
          }
        />
      )}
        {productoSeleccionado && (
          <ModalDetalleProducto
            producto={productoSeleccionado.producto}
            desdeReposicion={productoSeleccionado.desdeReposicion}
            onCerrar={cerrarDetalleProducto}
          />
        )}

    </main>
  );
};

export default Stock;