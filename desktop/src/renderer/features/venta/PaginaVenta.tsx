/**
 * Pantalla de venta: primera pantalla de la app.
 * La confirmación de la venta (transacción, stock, caja) se conecta en la etapa 5;
 * hasta entonces el botón de confirmar queda deshabilitado. Desde la etapa 4, si la
 * caja está cerrada se avisa y se ofrece abrirla en un paso.
 */
import AvisoCaja from './componentes/AvisoCaja';
import BuscadorVentas from './componentes/BuscadorVentas';
import Carrito from './componentes/Carrito';
import FiltrosCategorias from './componentes/FiltrosCategorias';
import ListaProductos from './componentes/ListaProductos';
import { TODAS, useVenta } from './useVenta';
import './Ventas.css';

export default function PaginaVenta() {
  const venta = useVenta();

  return (
    <div className="ventas">
      <section className="ventas-productos">
        <div className="ventas-header">
          <h2>Nueva venta</h2>
          <p>Seleccioná productos para agregarlos al carrito.</p>
        </div>

        <AvisoCaja />

        <BuscadorVentas value={venta.busqueda} onChange={venta.setBusqueda} />

        {venta.categorias.length > 1 && (
          <FiltrosCategorias
            categorias={venta.categorias}
            categoriaActual={venta.categoria}
            onCambiarCategoria={venta.setCategoria}
          />
        )}

        <ListaProductos
          productos={venta.productosFiltrados}
          cargando={venta.cargando}
          catalogoVacio={venta.catalogoVacio}
          busqueda={venta.busqueda}
          categoria={venta.categoria}
          onAgregar={(producto) => venta.despachar({ tipo: 'agregar', producto })}
          onLimpiar={() => {
            venta.setBusqueda('');
            venta.setCategoria(TODAS);
          }}
        />
      </section>

      <Carrito
        lineas={venta.carrito}
        articulos={venta.articulos}
        total={venta.total}
        metodoPago={venta.metodoPago}
        finalizando={venta.finalizando}
        onDespachar={venta.despachar}
        onCambiarMetodo={venta.setMetodoPago}
        onFinalizar={() => venta.setFinalizando(true)}
        onVolver={() => venta.setFinalizando(false)}
        onCancelarVenta={venta.cancelarVenta}
      />
    </div>
  );
}
