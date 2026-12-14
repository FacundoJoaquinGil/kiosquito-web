import { useState } from 'react';

import { formatearDinero } from '../../../../shared/dinero';
import ConfirmacionAccion from '../../../ui/ConfirmacionAccion';
import '../estilos/ResumenVenta.css';

interface ResumenVentaProps {
  total: number;
  tieneProductos: boolean;
  cajaAbierta: boolean;
  onCobrar: () => void;
  onCancelarVenta: () => void;
}

export default function ResumenVenta({ total, tieneProductos, cajaAbierta, onCobrar, onCancelarVenta }: ResumenVentaProps) {
  const [confirmando, setConfirmando] = useState(false);

  if (confirmando) {
    return (
      <div className="resumen resumen-confirmacion">
        <ConfirmacionAccion
          titulo="¿Cancelar esta venta?"
          mensaje="Se quitarán todos los productos del carrito."
          textoCancelar="Volver"
          textoConfirmar="Cancelar venta"
          onCancelar={() => setConfirmando(false)}
          onConfirmar={() => {
            onCancelarVenta();
            setConfirmando(false);
          }}
        />
      </div>
    );
  }

  return (
    <div className="resumen">
      <div className="resumen-linea">
        <span>Total</span>
        <strong>{formatearDinero(total)}</strong>
      </div>

      <button
        type="button"
        className="btn-cobrar"
        disabled={!tieneProductos || !cajaAbierta}
        title={cajaAbierta ? undefined : 'Abrí la caja para poder cobrar'}
        onClick={onCobrar}
      >
        Cobrar (F2)
      </button>

      {tieneProductos && (
        <button type="button" className="btn-cancelar-venta" onClick={() => setConfirmando(true)}>
          Cancelar venta
        </button>
      )}
    </div>
  );
}
