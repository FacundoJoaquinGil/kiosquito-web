/**
 * Cobro: 1 efectivo, 2 transferencia, 3 tarjeta; Enter confirma; Escape vuelve.
 * En efectivo, «paga con» es opcional y muestra el vuelto. Al elegir efectivo con el
 * teclado, el foco pasa a «paga con»; Escape desde ahí vuelve a los medios de pago.
 */
import { useEffect, useRef, type KeyboardEvent } from 'react';

import { formatearDinero, parsearImporte } from '../../../../shared/dinero';
import { METODOS_PAGO, NOMBRE_METODO_PAGO, type MetodoPago } from '../../../../shared/modelos';
import { Aviso } from '../../../ui/Formulario';
import '../estilos/FinalizarVenta.css';

interface FinalizarVentaProps {
  metodoPago: MetodoPago;
  total: number;
  pagaCon: string;
  enviando: boolean;
  error: string | null;
  onCambiarMetodo: (metodo: MetodoPago) => void;
  onCambiarPagaCon: (valor: string) => void;
  onVolver: () => void;
  onConfirmar: (pagaConCentavos: number | null) => void;
}

export default function FinalizarVenta({
  metodoPago,
  total,
  pagaCon,
  enviando,
  error,
  onCambiarMetodo,
  onCambiarPagaCon,
  onVolver,
  onConfirmar,
}: FinalizarVentaProps) {
  const panel = useRef<HTMLDivElement>(null);
  const campoPagaCon = useRef<HTMLInputElement>(null);
  const pagaConCentavos = pagaCon.trim() === '' ? null : parsearImporte(pagaCon);
  const pagaConInvalido = pagaCon.trim() !== '' && pagaConCentavos === null;
  const noAlcanza = pagaConCentavos !== null && pagaConCentavos < total;
  const efectivo = metodoPago === 'EFECTIVO';
  const puedeConfirmar = !enviando && !(efectivo && (pagaConInvalido || noAlcanza));

  // React solo aplica autoFocus a campos y botones: el panel se enfoca a mano para que
  // Enter confirme apenas se abre el cobro con F2 (si no, el foco queda en el buscador).
  useEffect(() => {
    panel.current?.focus();
  }, []);

  function confirmar() {
    if (puedeConfirmar) onConfirmar(efectivo ? pagaConCentavos : null);
  }

  function teclas(evento: KeyboardEvent<HTMLDivElement>) {
    const enCampo = evento.target instanceof HTMLInputElement;
    if (evento.key === 'Enter') {
      evento.preventDefault();
      confirmar();
    } else if (evento.key === 'Escape') {
      evento.preventDefault();
      evento.stopPropagation();
      if (enCampo) panel.current?.focus();
      else onVolver();
    } else if (!enCampo && ['1', '2', '3'].includes(evento.key)) {
      evento.preventDefault();
      const metodo = METODOS_PAGO[Number(evento.key) - 1]!;
      onCambiarMetodo(metodo);
      if (metodo === 'EFECTIVO') setTimeout(() => campoPagaCon.current?.focus(), 0);
    }
  }

  return (
    <div className="finalizar-venta" ref={panel} tabIndex={-1} onKeyDown={teclas} aria-label="Cobro">
      <div className="finalizar-venta-header">
        <h3>Cobrar</h3>
        <p>Elegí el medio de pago y confirmá con Enter.</p>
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

      {efectivo && (
        <div className="finalizar-venta-seccion">
          <label className="finalizar-paga-con">
            <span>Paga con (opcional)</span>
            <input
              ref={campoPagaCon}
              type="text"
              inputMode="decimal"
              value={pagaCon}
              placeholder="$ 0"
              onChange={(evento) => onCambiarPagaCon(evento.target.value)}
              aria-invalid={pagaConInvalido || noAlcanza ? true : undefined}
            />
          </label>
          {pagaConCentavos !== null && !noAlcanza && (
            <p className="finalizar-vuelto">
              Vuelto: <strong>{formatearDinero(pagaConCentavos - total)}</strong>
            </p>
          )}
          {noAlcanza && <p className="finalizar-falta">No alcanza: faltan {formatearDinero(total - pagaConCentavos!)}.</p>}
          {pagaConInvalido && <p className="finalizar-falta">Escribí un importe válido (por ejemplo 10000).</p>}
        </div>
      )}

      <div className="finalizar-total">
        <span>Total</span>
        <strong>{formatearDinero(total)}</strong>
      </div>

      {error && <Aviso tipo="error">{error}</Aviso>}

      <div className="finalizar-acciones">
        <button type="button" className="btn-volver-carrito" onClick={onVolver} disabled={enviando}>
          Volver (Esc)
        </button>
        <button type="button" className="btn-confirmar-venta" onClick={confirmar} disabled={!puedeConfirmar}>
          {enviando ? 'Registrando…' : 'Confirmar (Enter)'}
        </button>
      </div>
    </div>
  );
}
