/**
 * Pantalla de stock: listado, búsqueda, filtros, alta y edición (propietario),
 * detalle con ingresos, ajustes, correcciones e historial.
 */
import type { Producto } from '../../../shared/modelos';
import { mensajeDeError } from '../../api/llamar';
import { esPropietario, useSesion } from '../../app/sesion/contexto';
import { Aviso } from '../../ui/Formulario';
import Paginacion from '../../ui/Paginacion';
import ModalCategorias from './componentes/ModalCategorias';
import ModalDetalleProducto from './componentes/ModalDetalleProducto';
import ModalProducto from './componentes/ModalProducto';
import ProductosReposicion from './componentes/ProductosReposicion';
import StockBuscador from './componentes/StockBuscador';
import StockFiltros from './componentes/StockFiltros';
import StockHeader from './componentes/StockHeader';
import StockResumen from './componentes/StockResumen';
import TablaProductos from './componentes/TablaProductos';
import { useStock } from './useStock';
import './Stock.css';

export default function PaginaStock() {
  const { perfil } = useSesion();
  const propietario = esPropietario(perfil);
  const stock = useStock();

  function guardado(producto: Producto) {
    stock.setFormulario(null);
    stock.recargar();
    stock.recargarCategorias();
    stock.setSeleccionado({ producto, desdeReposicion: false });
  }

  return (
    <main className="stock-page pagina-completa">
      <StockHeader
        propietario={propietario}
        onNuevoProducto={() => stock.setFormulario({})}
        onCategorias={() => stock.setViendoCategorias(true)}
      />

      <div className="stock-content">
        {stock.error !== null && <Aviso tipo="error">{mensajeDeError(stock.error)}</Aviso>}
        <StockResumen {...stock.resumen} />

        <div className="stock-toolbar">
          <StockBuscador busqueda={stock.busqueda} onBusquedaChange={stock.setBusqueda} />
          <StockFiltros
            filtroActivo={stock.filtro}
            onFiltroChange={stock.setFiltro}
            mostrarBajas={propietario && stock.productos.some((p) => p.eliminado)}
          />
        </div>

        <section className="stock-productos-section">
          <div className="stock-section-heading">
            <div>
              <h2>{stock.filtro === 'Dados de baja' ? 'Productos dados de baja' : 'Productos registrados'}</h2>
              <span>
                Mostrando {stock.desde}–{stock.hasta} de {stock.totalFiltrados} productos
              </span>
            </div>
          </div>

          <TablaProductos
            productos={stock.productosPagina}
            cargando={stock.cargando}
            catalogoVacio={stock.vigentes.length === 0 && stock.filtro !== 'Dados de baja'}
            puedeCrear={propietario}
            onCrear={() => stock.setFormulario({})}
            busqueda={stock.busqueda}
            onLimpiarBusqueda={() => stock.setBusqueda('')}
            onProductoClick={(producto) => stock.setSeleccionado({ producto, desdeReposicion: false })}
          />

          <Paginacion paginaActual={stock.paginaActual} totalPaginas={stock.totalPaginas} onCambiarPagina={stock.setPagina} />
        </section>

        <ProductosReposicion
          productos={stock.vigentes}
          onVerTodos={() => stock.setFiltro('Reposición')}
          onProductoClick={(producto) => stock.setSeleccionado({ producto, desdeReposicion: true })}
        />
      </div>

      {stock.formulario && (
        <ModalProducto
          {...(stock.formulario.producto ? { producto: stock.formulario.producto } : {})}
          categorias={stock.categorias}
          alCerrar={() => stock.setFormulario(null)}
          alGuardar={guardado}
          alCambiarCategorias={stock.recargarCategorias}
        />
      )}
      {stock.seleccionado && !stock.formulario && (
        <ModalDetalleProducto
          key={stock.seleccionado.producto.id}
          producto={stock.seleccionado.producto}
          rol={perfil.rol ?? 'EMPLOYEE'}
          desdeReposicion={stock.seleccionado.desdeReposicion}
          alCerrar={() => stock.setSeleccionado(null)}
          alEditar={(producto) => stock.setFormulario({ producto })}
          alCambiar={stock.recargar}
        />
      )}
      {stock.viendoCategorias && (
        <ModalCategorias
          categorias={stock.categorias}
          alCerrar={() => stock.setViendoCategorias(false)}
          alCambiar={() => {
            stock.recargarCategorias();
            stock.recargar();
          }}
        />
      )}
    </main>
  );
}
