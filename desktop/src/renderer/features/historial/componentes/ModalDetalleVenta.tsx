/**
 * Detalle de una venta: ítems con el precio con que se vendieron, pago, vuelto, y sus
 * cancelaciones o devoluciones. Se puede cancelarla, registrar devoluciones y marcar
 * reintegros pendientes como entregados: el propietario en cualquier venta; el empleado,
 * solo en ventas de la caja abierta (el proceso principal vuelve a controlarlo).
 */
import { useState } from 'react';

import { cantidadDevolvible } from '../../../../shared/devoluciones';
import { formatearCantidad, formatearDinero } from '../../../../shared/dinero';
import { NOMBRE_ESTADO_VENTA, NOMBRE_METODO_PAGO, type SesionCaja, type Venta } from '../../../../shared/modelos';
import { llamar, mensajeDeError } from '../../../api/llamar';
import { useDatos } from '../../../api/useDatos';
import { esPropietario, useSesion } from '../../../app/sesion/contexto';
import { Aviso } from '../../../ui/Formulario';
import Modal from '../../../ui/Modal';
import { fechaHoraCorta } from '../../../ui/texto';
import FormularioDevolucion from './FormularioDevolucion';
import './detalleVenta.css';

interface Props {
  ventaId: number;
  alCerrar: () => void;
  /** Se llama cuando la venta cambia (cancelación, devolución, reintegro entregado). */
  alCambiar?: () => void;
}

export default function ModalDetalleVenta({ ventaId, alCerrar, alCambiar }: Props) {
  const { perfil } = useSesion();
  const propietario = esPropietario(perfil);
  const { datos: venta, cargando, error, recargar } = useDatos<Venta | null>(
    () => llamar(window.kiosquito.ventas.obtener({ id: ventaId })),
    null,
  );
  const caja = useDatos<{ sesion: SesionCaja | null }>(() => llamar(window.kiosquito.caja.estado()), { sesion: null });
  const [accion, setAccion] = useState<'CANCELACION' | 'DEVOLUCION' | null>(null);
  const [aviso, setAviso] = useState<{ tipo: 'exito' | 'error'; texto: string } | null>(null);

  function cambio(texto: string) {
    setAccion(null);
    setAviso({ tipo: 'exito', texto });
    recargar();
    alCambiar?.();
  }

  async function marcarEntregado(devolucionId: number) {
    try {
      await llamar(window.kiosquito.devoluciones.marcarEntregado({ devolucionId }));
      cambio('Reintegro marcado como entregado.');
    } catch (problema) {
      setAviso({ tipo: 'error', texto: mensajeDeError(problema) });
    }
  }

  const conDevoluciones = (venta?.devoluciones.length ?? 0) > 0;
  const deLaCajaAbierta = venta !== null && caja.datos.sesion?.id === venta.sesionCajaId;
  const puedeOperar = propietario || deLaCajaAbierta;
  const puedeCancelar = puedeOperar && venta?.estado === 'COMPLETADA' && !conDevoluciones;
  const puedeDevolver = puedeOperar && venta !== null && venta.estado !== 'CANCELADA' && venta.items.some((i) => cantidadDevolvible(i) > 0);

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
            {fechaHoraCorta(venta.fecha)} · {venta.rol === 'OWNER' ? 'Propietario' : 'Empleado'} ·{' '}
            <span className={`estado-venta estado-venta--${venta.estado.toLowerCase()}`}>{NOMBRE_ESTADO_VENTA[venta.estado]}</span>
          </p>
          <table className="detalle-venta__tabla">
            <thead>
              <tr>
                <th>Producto</th>
                <th>Cantidad</th>
                {conDevoluciones && <th>Devuelto</th>}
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
                  {conDevoluciones && (
                    <td>{item.cantidadDevueltaMilesimas > 0 ? formatearCantidad(item.cantidadDevueltaMilesimas, item.unidad) : '—'}</td>
                  )}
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
            {conDevoluciones && (
              <>
                <div>
                  <dt>Reintegrado</dt>
                  <dd>− {formatearDinero(venta.totalCentavos - venta.totalNetoCentavos)}</dd>
                </div>
                <div className="detalle-venta__total">
                  <dt>Neto</dt>
                  <dd>{formatearDinero(venta.totalNetoCentavos)}</dd>
                </div>
              </>
            )}
          </dl>

          {conDevoluciones && (
            <section className="detalle-venta__devoluciones" aria-label="Cancelaciones y devoluciones">
              <h3>{venta.estado === 'CANCELADA' ? 'Cancelación' : 'Devoluciones'}</h3>
              <ul>
                {venta.devoluciones.map((d) => (
                  <li key={d.id}>
                    <div>
                      <strong>
                        {d.tipo === 'CANCELACION' ? 'Venta cancelada' : d.items.map((i) => `${i.nombre} ${i.unidad === 'KG' ? formatearCantidad(i.cantidadMilesimas, 'KG') : `×${i.cantidadMilesimas / 1000}`}`).join(', ')}
                      </strong>
                      <span>
                        {fechaHoraCorta(d.fecha)} · {d.rol === 'OWNER' ? 'Propietario' : 'Empleado'} · {d.motivo}
                        {d.items.some((i) => !i.reponeStock) && ' · no volvió todo al stock'}
                      </span>
                    </div>
                    <div className="detalle-venta__reintegro">
                      <strong>− {formatearDinero(d.importeCentavos)}</strong>
                      {d.reintegroEntregado ? (
                        <span className="reintegro reintegro--entregado">
                          {d.metodoPago === 'EFECTIVO' ? 'Salió de la caja' : `Reintegrado por ${NOMBRE_METODO_PAGO[d.metodoPago].toLowerCase()}`}
                        </span>
                      ) : (
                        <>
                          <span className="reintegro reintegro--pendiente">Reintegro pendiente</span>
                          {puedeOperar && (
                            <button type="button" className="boton boton--enlace" onClick={() => void marcarEntregado(d.id)}>
                              Marcar entregado
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {aviso && accion === null && <Aviso tipo={aviso.tipo}>{aviso.texto}</Aviso>}
          {!propietario && !deLaCajaAbierta && venta.estado !== 'CANCELADA' && (
            <p className="detalle-venta__nota">Esta venta es de una caja anterior: si hay que cancelarla o devolverla, lo hace el propietario.</p>
          )}

          {accion === null && (puedeDevolver || puedeCancelar) && (
            <div className="detalle-venta__acciones">
              {puedeDevolver && (
                <button
                  type="button"
                  className="boton boton--secundario boton--chico"
                  onClick={() => {
                    setAviso(null);
                    setAccion('DEVOLUCION');
                  }}
                >
                  Registrar devolución
                </button>
              )}
              {puedeCancelar && (
                <button
                  type="button"
                  className="boton boton--enlace detalle-venta__cancelar"
                  onClick={() => {
                    setAviso(null);
                    setAccion('CANCELACION');
                  }}
                >
                  Cancelar venta
                </button>
              )}
            </div>
          )}

          {accion && (
            <FormularioDevolucion
              venta={venta}
              tipo={accion}
              alCancelar={() => setAccion(null)}
              alTerminar={(resultado) =>
                cambio(
                  resultado.devolucion.tipo === 'CANCELACION'
                    ? 'Venta cancelada.'
                    : `Devolución registrada: ${formatearDinero(resultado.devolucion.importeCentavos)}.`,
                )
              }
            />
          )}
        </>
      )}
    </Modal>
  );
}
