/**
 * Pantalla de stock.
 * Etapa 1: interfaz migrada con los campos del MVP. El alta, la edición y los
 * movimientos de stock se conectan en la etapa 3.
 */
import Paginacion from '../../ui/Paginacion';
import ModalDetalleProducto from './componentes/ModalDetalleProducto';
import ModalNuevoProducto from './componentes/ModalNuevoProducto';
import ProductosReposicion from './componentes/ProductosReposicion';
import StockBuscador from './componentes/StockBuscador';
import StockFiltros from './componentes/StockFiltros';
import StockHeader from './componentes/StockHeader';
import StockResumen from './componentes/StockResumen';
import TablaProductos from './componentes/TablaProductos';
import { useStock } from './useStock';
import './Stock.css';

export default function PaginaStock() {
  const stock = useStock();

  return (
    <main className="stock-page">
      <StockHeader onNuevoProducto={() => stock.setCreando(true)} />

      <div className="stock-content">
        <StockResumen {...stock.resumen} />

        <div className="stock-toolbar">
          <StockBuscador busqueda={stock.busqueda} onBusquedaChange={stock.setBusqueda} />
          <StockFiltros filtroActivo={stock.filtro} onFiltroChange={stock.setFiltro} />
        </div>

        <section className="stock-productos-section">
          <div className="stock-section-heading">
            <div>
              <h2>Productos registrados</h2>
              <span>
                Mostrando {stock.desde}–{stock.hasta} de {stock.totalFiltrados} productos
              </span>
            </div>
          </div>

          <TablaProductos
            productos={stock.productosPagina}
            cargando={stock.cargando}
            catalogoVacio={stock.productos.length === 0}
            busqueda={stock.busqueda}
            onLimpiarBusqueda={() => stock.setBusqueda('')}
            onProductoClick={(producto) => stock.setSeleccionado({ producto, desdeReposicion: false })}
          />

          <Paginacion paginaActual={stock.paginaActual} totalPaginas={stock.totalPaginas} onCambiarPagina={stock.setPagina} />
        </section>

        <ProductosReposicion
          productos={stock.productos}
          onVerTodos={() => stock.setFiltro('Reposición')}
          onProductoClick={(producto) => stock.setSeleccionado({ producto, desdeReposicion: true })}
        />
      </div>

      {stock.creando && <ModalNuevoProducto onCerrar={() => stock.setCreando(false)} />}
      {stock.seleccionado && (
        <ModalDetalleProducto
          producto={stock.seleccionado.producto}
          desdeReposicion={stock.seleccionado.desdeReposicion}
          onCerrar={() => stock.setSeleccionado(null)}
        />
      )}
    </main>
  );
}
