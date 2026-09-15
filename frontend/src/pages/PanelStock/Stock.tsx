import { useEffect, useState } from "react";

import "./Stock.css";

import StockHeader from "../../components/Stock/StockHeader";
import StockResumen from "../../components/Stock/StockResumen";
import StockBuscador from "../../components/Stock/StockBuscador";
import StockFiltros from "../../components/Stock/StockFiltros";
import TablaProductos from "../../components/Stock/TablaProductos";
import ProductosReposicion from "../../components/Stock/ProductosReposicion";
import ModalNuevoProducto from "../../components/Stock/ModalNuevoProducto";
import Paginacion from "../../components/Registro/Paginacion";

import { PRODUCTOS_MOCK } from "../../mocks/productosMock";

type FiltroStock =
  | "Todos"
  | "Bajo"
  | "Sin stock"
  | "Por vencer";

const PRODUCTOS_POR_PAGINA = 10;

const Stock = () => {

  /* =====================================================
     ESTADOS
  ===================================================== */

  const [busqueda, setBusqueda] = useState("");

  const [filtroActivo, setFiltroActivo] =
    useState<FiltroStock>("Todos");

  const [paginaActual, setPaginaActual] =
    useState(1);

  const [mostrarNuevoProducto, setMostrarNuevoProducto] =
    useState(false);


  /* =====================================================
     PRODUCTOS
  ===================================================== */

  const productos = PRODUCTOS_MOCK;


  /* =====================================================
     RESUMEN
  ===================================================== */

  const totalProductos = productos.length;

  const stockBajo = productos.filter(
    (producto) =>
      producto.stockActual > 0 &&
      producto.stockActual <= producto.stockMinimo
  ).length;

  const sinStock = productos.filter(
    (producto) =>
      producto.stockActual === 0
  ).length;

  const porVencer = productos.filter(
    (producto) => {

      if (!producto.fechaVencimiento) {
        return false;
      }

      const hoy = new Date();

      const vencimiento = new Date(
        producto.fechaVencimiento
      );

      const diferencia =
        vencimiento.getTime() -
        hoy.getTime();

      const dias =
        diferencia /
        (1000 * 60 * 60 * 24);

      return dias >= 0 && dias <= 15;
    }
  ).length;


  /* =====================================================
     FILTRADO
  ===================================================== */

  const productosFiltrados = productos.filter(
    (producto) => {

      const texto = busqueda
        .toLowerCase()
        .trim();

      const coincideBusqueda =
        producto.nombre
          .toLowerCase()
          .includes(texto) ||

        producto.codigo
          .toLowerCase()
          .includes(texto) ||

        producto.marca
          .toLowerCase()
          .includes(texto);


      if (!coincideBusqueda) {
        return false;
      }


      /* -------------------------
         STOCK BAJO
      ------------------------- */

      if (filtroActivo === "Bajo") {

        return (
          producto.stockActual > 0 &&
          producto.stockActual <=
            producto.stockMinimo
        );
      }


      /* -------------------------
         SIN STOCK
      ------------------------- */

      if (filtroActivo === "Sin stock") {

        return (
          producto.stockActual === 0
        );
      }


      /* -------------------------
         POR VENCER
      ------------------------- */

      if (filtroActivo === "Por vencer") {

        if (!producto.fechaVencimiento) {
          return false;
        }

        const hoy = new Date();

        const vencimiento = new Date(
          producto.fechaVencimiento
        );

        const diferencia =
          vencimiento.getTime() -
          hoy.getTime();

        const dias =
          diferencia /
          (1000 * 60 * 60 * 24);

        return (
          dias >= 0 &&
          dias <= 15
        );
      }


      /* -------------------------
         TODOS
      ------------------------- */

      return true;
    }
  );


  /* =====================================================
     PAGINACIÓN
  ===================================================== */

  const totalProductosFiltrados =
    productosFiltrados.length;

  const totalPaginas =
    Math.ceil(
      totalProductosFiltrados /
      PRODUCTOS_POR_PAGINA
    );


  const indiceInicial =
    (paginaActual - 1) *
    PRODUCTOS_POR_PAGINA;


  const productosPagina =
    productosFiltrados.slice(
      indiceInicial,
      indiceInicial +
        PRODUCTOS_POR_PAGINA
    );


  const desde =
    totalProductosFiltrados === 0
      ? 0
      : indiceInicial + 1;


  const hasta =
    Math.min(
      indiceInicial +
        PRODUCTOS_POR_PAGINA,
      totalProductosFiltrados
    );


  /* =====================================================
     RESET DE PAGINA
     
     Cuando cambia la búsqueda o el filtro,
     volvemos automáticamente a la página 1.
  ===================================================== */

    useEffect(() => {
      setPaginaActual(1);
    }, [busqueda, filtroActivo]);

    useEffect(() => {
      if (
        totalPaginas > 0 &&
        paginaActual > totalPaginas
      ) {
        setPaginaActual(totalPaginas);
      }
    }, [paginaActual, totalPaginas]);

  /* =====================================================
     RENDER
  ===================================================== */

  return (
    <main className="stock-page">

      <StockHeader
        onNuevoProducto={() =>
          setMostrarNuevoProducto(true)
        }
      />


      <div className="stock-content">

        {/* ==============================================
            RESUMEN
        ============================================== */}

        <StockResumen
          totalProductos={totalProductos}
          stockBajo={stockBajo}
          sinStock={sinStock}
          porVencer={porVencer}
        />


        {/* ==============================================
            BUSCADOR + FILTROS
        ============================================== */}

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


        {/* ==============================================
            ALERTA DE VENCIMIENTOS
        ============================================== */}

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
              onClick={() => setFiltroActivo("Por vencer")}
            >
              Ver productos
              <span>→</span>
            </button>

          </div>

        )}


        {/* ==============================================
            PRODUCTOS
        ============================================== */}

        <section className="stock-productos-section">

          <div className="stock-section-heading">

            <div>

              <h2>
                Productos registrados
              </h2>

              <span>
                Mostrando {desde}–{hasta} de{" "}
                {totalProductosFiltrados} productos
              </span>

            </div>

          </div>


          <TablaProductos
            productos={productosPagina}
            busqueda={busqueda}
          />


          {/* ============================================
              PAGINACIÓN
          ============================================ */}

          <Paginacion
            paginaActual={paginaActual}
            totalPaginas={totalPaginas}
            onCambiarPagina={setPaginaActual}
          />

        </section>


        {/* ==============================================
            PRODUCTOS PARA REPOSICIÓN
        ============================================== */}

        <ProductosReposicion
          productos={productos}
        />

      </div>


      {/* ================================================
          MODAL NUEVO PRODUCTO
      ================================================= */}

      {mostrarNuevoProducto && (

        <ModalNuevoProducto
          onCerrar={() =>
            setMostrarNuevoProducto(false)
          }
        />

      )}

    </main>
  );
};

export default Stock;