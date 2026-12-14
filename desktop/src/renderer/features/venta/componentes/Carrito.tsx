import type { Dispatch } from 'react';

import type { MetodoPago } from '../../../../shared/modelos';
import carritoImg from '../../../assets/iconos/carrito.svg';
import type { AccionCarrito, LineaCarrito } from '../carrito';
import CarritoItem from './CarritoItem';
import FinalizarVenta from './FinalizarVenta';
import ResumenVenta from './ResumenVenta';
import '../estilos/Carrito.css';

interface CarritoProps {
  lineas: LineaCarrito[];
  articulos: number;
  total: number;
  metodoPago: MetodoPago;
  finalizando: boolean;
  onDespachar: Dispatch<AccionCarrito>;
  onCambiarMetodo: (metodo: MetodoPago) => void;
  onFinalizar: () => void;
  onVolver: () => void;
  onCancelarVenta: () => void;
}

export default function Carrito({
  lineas,
  articulos,
  total,
  metodoPago,
  finalizando,
  onDespachar,
  onCambiarMetodo,
  onFinalizar,
  onVolver,
  onCancelarVenta,
}: CarritoProps) {
  return (
    <aside className="carrito" aria-label="Carrito">
      <div className="carrito-header">
        <div className="carrito-header-contenido">
          <div className="carrito-header-info">
            <h2>Carrito</h2>
            <span>
              {articulos} {articulos === 1 ? 'producto' : 'productos'}
            </span>
          </div>
        </div>
      </div>

      <div className="carrito-lista">
        {finalizando ? (
          <FinalizarVenta metodoPago={metodoPago} total={total} onCambiarMetodo={onCambiarMetodo} onVolver={onVolver} />
        ) : lineas.length === 0 ? (
          <div className="carrito-vacio">
            <img src={carritoImg} alt="" className="carrito-vacio-icono" />
            <h3>Tu carrito está vacío</h3>
            <p>Agregá productos para comenzar.</p>
          </div>
        ) : (
          lineas.map((linea) => <CarritoItem key={linea.producto.id} linea={linea} onDespachar={onDespachar} />)
        )}
      </div>

      {!finalizando && (
        <ResumenVenta
          total={total}
          tieneProductos={lineas.length > 0}
          onFinalizarVenta={onFinalizar}
          onCancelarVenta={onCancelarVenta}
        />
      )}
    </aside>
  );
}
