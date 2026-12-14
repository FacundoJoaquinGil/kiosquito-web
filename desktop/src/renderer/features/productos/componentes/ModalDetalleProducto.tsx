/**
 * Detalle de un producto. La edición se agrega en la etapa 3.
 */
import { formatearCantidad, formatearDinero } from '../../../../shared/dinero';
import type { Producto } from '../../../../shared/modelos';
import { useTeclaEscape } from '../../../ui/useTeclaEscape';
import { estaSinStock } from '../estadoStock';
import '../estilos/ModalDetalleProducto.css';

interface ModalDetalleProductoProps {
  producto: Producto;
  desdeReposicion: boolean;
  onCerrar: () => void;
}

export default function ModalDetalleProducto({ producto, desdeReposicion, onCerrar }: ModalDetalleProductoProps) {
  useTeclaEscape(onCerrar);
  const sinStock = estaSinStock(producto);
  const cantidad = (milesimas: number) => formatearCantidad(milesimas, producto.unidadVenta);
  const minimo = producto.stockMinimoMilesimas;

  return (
    <div className="modal-detalle-overlay" onClick={onCerrar}>
      <div
        className="modal-detalle"
        role="dialog"
        aria-modal="true"
        aria-labelledby="detalle-producto-titulo"
        onClick={(evento) => evento.stopPropagation()}
      >
        <div className="modal-detalle-header">
          <div className="modal-detalle-titulo">
            <span className="modal-detalle-label">Detalle del producto</span>
            <div className="modal-detalle-nombre">
              <h2 id="detalle-producto-titulo">{producto.nombre}</h2>
            </div>
          </div>
          <button type="button" className="modal-detalle-cerrar" onClick={onCerrar} aria-label="Cerrar">
            ×
          </button>
        </div>

        <div className="modal-detalle-contenido">
          {desdeReposicion && minimo !== null && (
            <div className={`detalle-alerta-reposicion ${sinStock ? 'detalle-alerta-reposicion--danger' : ''}`}>
              <div className="detalle-alerta-reposicion-icono">!</div>
              <div className="detalle-alerta-reposicion-contenido">
                <strong>{sinStock ? 'Producto sin stock' : 'Producto necesita reposición'}</strong>
                <p>
                  {sinStock
                    ? `No hay stock disponible. El mínimo configurado es ${cantidad(minimo)}.`
                    : `Hay ${cantidad(producto.stockMilesimas)} disponibles y el mínimo es ${cantidad(minimo)}.`}
                </p>
              </div>
            </div>
          )}

          <section className="detalle-seccion">
            <h3>Información general</h3>
            <div className="detalle-grid">
              <div className="detalle-dato">
                <span>Código</span>
                <strong>{producto.codigo}</strong>
              </div>
              <div className="detalle-dato">
                <span>Categoría</span>
                <strong>{producto.categoria ?? 'Sin categoría'}</strong>
              </div>
              <div className="detalle-dato">
                <span>Se vende por</span>
                <strong>{producto.unidadVenta === 'KG' ? 'Kilo' : 'Unidad'}</strong>
              </div>
            </div>
            {producto.descripcion && (
              <div className="detalle-dato detalle-dato--descripcion">
                <span>Descripción</span>
                <strong>{producto.descripcion}</strong>
              </div>
            )}
          </section>

          <section className="detalle-seccion">
            <h3>Stock y precio</h3>
            <div className="detalle-grid">
              <div className="detalle-dato">
                <span>Stock actual</span>
                <strong>{cantidad(producto.stockMilesimas)}</strong>
              </div>
              <div className="detalle-dato">
                <span>Stock mínimo</span>
                <strong>{minimo === null ? 'Sin aviso' : cantidad(minimo)}</strong>
              </div>
              <div className="detalle-dato">
                <span>Precio de venta</span>
                <strong>
                  {formatearDinero(producto.precioCentavos)}
                  {producto.unidadVenta === 'KG' ? ' / kg' : ''}
                </strong>
              </div>
            </div>
          </section>
        </div>

        <div className="modal-detalle-footer">
          <button type="button" className="modal-detalle-cerrar-button" onClick={onCerrar}>
            Cerrar
          </button>
        </div>
      </div>
    </div>
  );
}
