/**
 * Pantalla de venta: la primera de la app. Todo se puede hacer sin mouse (13.6):
 *   - El foco vuelve siempre al buscador. El lector escribe el código y Enter: suma una unidad.
 *   - "6*" antes del código suma seis. + y − (con el buscador vacío) cambian el último producto.
 *   - Los productos por kilo piden el peso en gramos.
 *   - F2 abre el cobro: 1 efectivo, 2 transferencia, 3 tarjeta, Enter confirma, Esc vuelve.
 */
import { useCallback, useEffect, useRef, type KeyboardEvent } from 'react';

import { mensajeDeError } from '../../api/llamar';
import { Aviso } from '../../ui/Formulario';
import AvisoCaja from './componentes/AvisoCaja';
import BuscadorVentas from './componentes/BuscadorVentas';
import Carrito from './componentes/Carrito';
import FiltrosCategorias from './componentes/FiltrosCategorias';
import ListaProductos from './componentes/ListaProductos';
import PesoProducto from './componentes/PesoProducto';
import VentaRegistrada from './componentes/VentaRegistrada';
import { disponibleParaAgregar } from './carrito';
import { TODAS, useVenta } from './useVenta';
import './Ventas.css';

export default function PaginaVenta() {
  const venta = useVenta();
  const buscador = useRef<HTMLInputElement>(null);
  const enfocar = useCallback(() => setTimeout(() => buscador.current?.focus(), 0), []);
  const { abrirCobro, cobrando, pesando } = venta;

  // F2 cobra desde cualquier lugar de la pantalla.
  useEffect(() => {
    const manejar = (evento: globalThis.KeyboardEvent) => {
      if (evento.key === 'F2' && !cobrando && !pesando) {
        evento.preventDefault();
        abrirCobro();
      }
    };
    document.addEventListener('keydown', manejar);
    return () => document.removeEventListener('keydown', manejar);
  }, [abrirCobro, cobrando, pesando]);

  function teclasBuscador(evento: KeyboardEvent<HTMLInputElement>) {
    if (evento.key === 'Enter') {
      evento.preventDefault();
      venta.confirmarBusqueda();
    } else if (venta.busqueda === '' && (evento.key === '+' || evento.key === '-')) {
      evento.preventDefault();
      venta.cambiarUltimo(evento.key === '+' ? 1 : -1);
    } else if (evento.key === 'Escape' && venta.busqueda !== '') {
      evento.preventDefault();
      venta.setBusqueda('');
    }
  }

  return (
    <div className="ventas pagina-completa">
      <section className="ventas-productos">
        <div className="ventas-header">
          <h2>Nueva venta</h2>
          <p>Escaneá o seleccioná productos para agregarlos al carrito.</p>
        </div>

        {!venta.cajaCargando && !venta.cajaAbierta && <AvisoCaja alAbrir={venta.recargarCaja} alCerrarModal={enfocar} />}
        {venta.ultimaVenta && <VentaRegistrada venta={venta.ultimaVenta} />}
        {venta.aviso && <Aviso tipo="error">{venta.aviso}</Aviso>}
        {venta.errorCatalogo !== null && <Aviso tipo="error">{mensajeDeError(venta.errorCatalogo)}</Aviso>}

        <BuscadorVentas ref={buscador} value={venta.busqueda} onChange={venta.setBusqueda} onKeyDown={teclasBuscador} />

        {venta.categorias.length > 1 && (
          <FiltrosCategorias
            categorias={venta.categorias}
            categoriaActual={venta.categoria}
            onCambiarCategoria={(categoria) => {
              venta.setCategoria(categoria);
              enfocar();
            }}
          />
        )}

        <ListaProductos
          productos={venta.productosFiltrados}
          cargando={venta.cargando}
          catalogoVacio={venta.catalogoVacio}
          busqueda={venta.busqueda}
          categoria={venta.categoria}
          onAgregar={(producto) => {
            venta.agregar(producto);
            if (producto.unidadVenta !== 'KG') enfocar();
          }}
          onLimpiar={() => {
            venta.setBusqueda('');
            venta.setCategoria(TODAS);
            enfocar();
          }}
        />
      </section>

      <Carrito
        lineas={venta.carrito}
        articulos={venta.articulos}
        total={venta.total}
        cajaAbierta={venta.cajaAbierta}
        cobrando={venta.cobrando}
        metodoPago={venta.metodoPago}
        pagaCon={venta.pagaCon}
        enviando={venta.enviando}
        errorCobro={venta.errorCobro}
        onDespachar={(accion) => {
          venta.despachar(accion);
          enfocar();
        }}
        onCobrar={venta.abrirCobro}
        onCambiarMetodo={venta.setMetodoPago}
        onCambiarPagaCon={venta.setPagaCon}
        onVolver={() => {
          venta.cerrarCobro();
          enfocar();
        }}
        onConfirmar={(pagaCon) => {
          void venta.confirmarVenta(pagaCon).then(enfocar);
        }}
        onCancelarVenta={() => {
          venta.cancelarVenta();
          enfocar();
        }}
      />

      {venta.pesando && (
        <PesoProducto
          producto={venta.pesando}
          disponibleMilesimas={disponibleParaAgregar(venta.carrito, venta.pesando)}
          alAgregar={(gramos) => {
            venta.agregar(venta.pesando!, gramos);
            venta.setPesando(null);
            enfocar();
          }}
          alCancelar={() => {
            venta.setPesando(null);
            enfocar();
          }}
        />
      )}
    </div>
  );
}
