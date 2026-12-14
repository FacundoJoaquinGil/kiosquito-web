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
  cajaAbierta: boolean;
  cobrando: boolean;
  metodoPago: MetodoPago;
  pagaCon: string;
  enviando: boolean;
  errorCobro: string | null;
  onDespachar: Dispatch<AccionCarrito>;
  onCobrar: () => void;
  onCambiarMetodo: (metodo: MetodoPago) => void;
  onCambiarPagaCon: (valor: string) => void;
  onVolver: () => void;
  onConfirmar: (pagaConCentavos: number | null) => void;
  onCancelarVenta: () => void;
}

export default function Carrito(props: CarritoProps) {
  const { lineas, articulos, total, cobrando } = props;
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
        {cobrando ? (
          <FinalizarVenta
            metodoPago={props.metodoPago}
            total={total}
            pagaCon={props.pagaCon}
            enviando={props.enviando}
            error={props.errorCobro}
            onCambiarMetodo={props.onCambiarMetodo}
            onCambiarPagaCon={props.onCambiarPagaCon}
            onVolver={props.onVolver}
            onConfirmar={props.onConfirmar}
          />
        ) : lineas.length === 0 ? (
          <div className="carrito-vacio">
            <img src={carritoImg} alt="" className="carrito-vacio-icono" />
            <h3>Tu carrito está vacío</h3>
            <p>Escaneá un código o elegí un producto.</p>
          </div>
        ) : (
          lineas.map((linea) => <CarritoItem key={linea.producto.id} linea={linea} onDespachar={props.onDespachar} />)
        )}
      </div>

      {!cobrando && (
        <ResumenVenta
          total={total}
          tieneProductos={lineas.length > 0}
          cajaAbierta={props.cajaAbierta}
          onCobrar={props.onCobrar}
          onCancelarVenta={props.onCancelarVenta}
        />
      )}
    </aside>
  );
}
