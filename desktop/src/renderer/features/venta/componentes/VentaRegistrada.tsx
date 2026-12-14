/** Confirmación de la última venta: número, total y vuelto. Queda hasta la próxima acción. */
import { formatearDinero } from '../../../../shared/dinero';
import { NOMBRE_METODO_PAGO, type Venta } from '../../../../shared/modelos';

export default function VentaRegistrada({ venta }: { venta: Venta }) {
  return (
    <div className="venta-registrada" role="status">
      <span>
        <strong>Venta #{venta.numero} registrada</strong> · {formatearDinero(venta.totalCentavos)} ·{' '}
        {NOMBRE_METODO_PAGO[venta.metodoPago]}
      </span>
      {venta.vueltoCentavos !== null && (
        <span className="venta-registrada__vuelto">Vuelto {formatearDinero(venta.vueltoCentavos)}</span>
      )}
    </div>
  );
}
