/** Detalle de una venta: ítems con el precio con que se vendieron, pago y vuelto. */
import { formatearCantidad, formatearDinero } from '../../../../shared/dinero';
import { NOMBRE_ESTADO_VENTA, NOMBRE_METODO_PAGO, type Venta } from '../../../../shared/modelos';
import { llamar } from '../../../api/llamar';
import { useDatos } from '../../../api/useDatos';
import { mensajeDeError } from '../../../api/llamar';
import { Aviso } from '../../../ui/Formulario';
import Modal from '../../../ui/Modal';
import { fechaHoraCorta } from '../../../ui/texto';
import './detalleVenta.css';

export default function ModalDetalleVenta({ ventaId, alCerrar }: { ventaId: number; alCerrar: () => void }) {
  const { datos: venta, cargando, error } = useDatos<Venta | null>(() => llamar(window.kiosquito.ventas.obtener({ id: ventaId })), null);

  return (
    <Modal
      etiqueta="Detalle de venta"
      titulo={venta ? `Venta #${venta.numero}` : 'Venta'}
      ancho="amplio"
      alCerrar={alCerrar}
      pie={
        <button type="button" className="boton boton--primario" onClick={alCerrar}>
          Cerrar
        </button>
      }
    >
      {error !== null && <Aviso tipo="error">{mensajeDeError(error)}</Aviso>}
      {!cargando && venta && (
        <>
          <p className="detalle-venta__meta">
            {fechaHoraCorta(venta.fecha)} · {venta.rol === 'OWNER' ? 'Propietario' : 'Empleado'} · {NOMBRE_ESTADO_VENTA[venta.estado]}
          </p>
          <table className="detalle-venta__tabla">
            <thead>
              <tr>
                <th>Producto</th>
                <th>Cantidad</th>
                <th>Precio</th>
                <th>Subtotal</th>
              </tr>
            </thead>
            <tbody>
              {venta.items.map((item) => (
                <tr key={item.id}>
                  <td>
                    <strong>{item.nombre}</strong>
                    <small>{item.codigo}</small>
                  </td>
                  <td>{formatearCantidad(item.cantidadMilesimas, item.unidad)}</td>
                  <td>
                    {formatearDinero(item.precioUnitarioCentavos)}
                    {item.unidad === 'KG' ? '/kg' : ''}
                  </td>
                  <td>{formatearDinero(item.subtotalCentavos)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <dl className="detalle-venta__totales">
            <div>
              <dt>Medio de pago</dt>
              <dd>{NOMBRE_METODO_PAGO[venta.metodoPago]}</dd>
            </div>
            {venta.pagaConCentavos !== null && (
              <div>
                <dt>Pagó con</dt>
                <dd>{formatearDinero(venta.pagaConCentavos)}</dd>
              </div>
            )}
            {venta.vueltoCentavos !== null && (
              <div>
                <dt>Vuelto</dt>
                <dd>{formatearDinero(venta.vueltoCentavos)}</dd>
              </div>
            )}
            <div className="detalle-venta__total">
              <dt>Total</dt>
              <dd>{formatearDinero(venta.totalCentavos)}</dd>
            </div>
          </dl>
        </>
      )}
    </Modal>
  );
}
