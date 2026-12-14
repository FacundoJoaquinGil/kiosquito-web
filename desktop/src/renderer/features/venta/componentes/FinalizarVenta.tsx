import { formatearDinero } from '../../../../shared/dinero';
import { METODOS_PAGO, NOMBRE_METODO_PAGO, type MetodoPago } from '../../../../shared/modelos';
import '../estilos/FinalizarVenta.css';

interface FinalizarVentaProps {
  metodoPago: MetodoPago;
  total: number;
  onCambiarMetodo: (metodo: MetodoPago) => void;
  onVolver: () => void;
  /** Se conecta en la etapa 5 (transacción de venta). Sin él, el botón queda deshabilitado. */
  onConfirmar?: () => void;
}

export default function FinalizarVenta({ metodoPago, total, onCambiarMetodo, onVolver, onConfirmar }: FinalizarVentaProps) {
  return (
    <div className="finalizar-venta">
      <div className="finalizar-venta-header">
        <h3>Finalizar venta</h3>
        <p>Revisá los datos antes de confirmar.</p>
      </div>

      <div className="finalizar-venta-seccion">
        <h4>Método de pago</h4>
        <div className="finalizar-metodos" role="radiogroup" aria-label="Método de pago">
          {METODOS_PAGO.map((metodo, indice) => (
            <button
              key={metodo}
              type="button"
              role="radio"
              aria-checked={metodoPago === metodo}
              className={metodoPago === metodo ? 'finalizar-metodo activo' : 'finalizar-metodo'}
              onClick={() => onCambiarMetodo(metodo)}
            >
              <span className="finalizar-metodo-tecla" aria-hidden="true">
                {indice + 1}
              </span>
              <span>{NOMBRE_METODO_PAGO[metodo]}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="finalizar-total">
        <span>Total</span>
        <strong>{formatearDinero(total)}</strong>
      </div>

      <div className="finalizar-acciones">
        <button type="button" className="btn-volver-carrito" onClick={onVolver}>
          Volver al carrito
        </button>
        <button
          type="button"
          className="btn-confirmar-venta"
          onClick={onConfirmar}
          disabled={onConfirmar === undefined}
        >
          Confirmar venta
        </button>
      </div>
    </div>
  );
}
