import { memo, type Dispatch } from 'react';

import { formatearCantidad, formatearDinero } from '../../../../shared/dinero';
import basura from '../../../assets/iconos/basura.svg';
import { importeLinea, puedeAumentar, type AccionCarrito, type LineaCarrito } from '../carrito';
import '../estilos/CarritoItem.css';

interface CarritoItemProps {
  linea: LineaCarrito;
  onDespachar: Dispatch<AccionCarrito>;
}

/** Memorizado: al cambiar una línea, las demás no se vuelven a dibujar. */
function CarritoItem({ linea, onDespachar }: CarritoItemProps) {
  const { producto } = linea;
  const sufijo = producto.unidadVenta === 'KG' ? ' / kg' : ' c/u';

  return (
    <article className="carrito-item">
      <div className="carrito-item-header">
        <div className="carrito-info">
          <h4>{producto.nombre}</h4>
          <span>
            {formatearDinero(producto.precioCentavos)}
            {sufijo}
          </span>
        </div>

        <button
          type="button"
          className="eliminar-btn"
          onClick={() => onDespachar({ tipo: 'quitar', id: producto.id })}
          aria-label={`Quitar ${producto.nombre}`}
        >
          <img src={basura} alt="" className="eliminar-icono" />
        </button>
      </div>

      <div className="carrito-item-footer">
        <div className="carrito-cantidad">
          <span className="cantidad-label">Cantidad</span>
          <div className="cantidad-controles">
            <button
              type="button"
              onClick={() => onDespachar({ tipo: 'disminuir', id: producto.id })}
              aria-label={`Disminuir ${producto.nombre}`}
            >
              −
            </button>
            <span>{formatearCantidad(linea.cantidadMilesimas, producto.unidadVenta)}</span>
            <button
              type="button"
              onClick={() => onDespachar({ tipo: 'aumentar', id: producto.id })}
              disabled={!puedeAumentar(linea)}
              title={puedeAumentar(linea) ? undefined : 'No hay más stock disponible'}
              aria-label={`Aumentar ${producto.nombre}`}
            >
              +
            </button>
          </div>
        </div>

        <strong className="carrito-subtotal">{formatearDinero(importeLinea(linea))}</strong>
      </div>
    </article>
  );
}

export default memo(CarritoItem);
