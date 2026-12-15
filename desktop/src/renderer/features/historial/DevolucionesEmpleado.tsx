/**
 * Devoluciones y cancelaciones hechas por el empleado (Administración, propietario).
 * El empleado solo puede hacerlas sobre ventas de la caja abierta; acá el propietario
 * las revisa. Tocar una abre el detalle de la venta.
 */
import { useEffect, useState } from 'react';

import { formatearDinero } from '../../../shared/dinero';
import { NOMBRE_METODO_PAGO, type DevolucionListada } from '../../../shared/modelos';
import { llamar, mensajeDeError } from '../../api/llamar';
import { Aviso } from '../../ui/Formulario';
import { fechaHoraCorta } from '../../ui/texto';
import ModalDetalleVenta from './componentes/ModalDetalleVenta';
import './componentes/detalleVenta.css';

const POR_PAGINA = 10;

export default function DevolucionesEmpleado() {
  const [devoluciones, setDevoluciones] = useState<DevolucionListada[]>([]);
  const [hayMas, setHayMas] = useState(false);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [detalle, setDetalle] = useState<number | null>(null);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let vigente = true;
    llamar(window.kiosquito.devoluciones.listar({ rol: 'EMPLOYEE', limite: POR_PAGINA })).then(
      (pagina) => {
        if (!vigente) return;
        setDevoluciones(pagina.devoluciones);
        setHayMas(pagina.hayMas);
        setCargando(false);
      },
      (problema: unknown) => {
        if (!vigente) return;
        setError(mensajeDeError(problema));
        setCargando(false);
      },
    );
    return () => {
      vigente = false;
    };
  }, [version]);

  async function anteriores() {
    const antesDe = devoluciones.at(-1)?.id;
    if (antesDe === undefined) return;
    setCargando(true);
    try {
      const pagina = await llamar(window.kiosquito.devoluciones.listar({ rol: 'EMPLOYEE', antesDe, limite: POR_PAGINA }));
      setDevoluciones((actuales) => [...actuales, ...pagina.devoluciones]);
      setHayMas(pagina.hayMas);
    } catch (problema) {
      setError(mensajeDeError(problema));
    } finally {
      setCargando(false);
    }
  }

  return (
    <div className="historial-ventas">
      {error && <Aviso tipo="error">{error}</Aviso>}
      {!cargando && devoluciones.length === 0 && !error && (
        <p className="caja-vacio">El empleado no hizo cancelaciones ni devoluciones.</p>
      )}
      {devoluciones.length > 0 && (
        <div className="historial-ventas__contenedor">
          <table className="historial-ventas__tabla">
            <thead>
              <tr>
                <th>Fecha</th>
                <th>Venta</th>
                <th>Motivo</th>
                <th>Reintegro</th>
                <th>Importe</th>
              </tr>
            </thead>
            <tbody>
              {devoluciones.map((d) => (
                <tr key={d.id} tabIndex={0} onClick={() => setDetalle(d.ventaId)} onKeyDown={(e) => e.key === 'Enter' && setDetalle(d.ventaId)}>
                  <td>{fechaHoraCorta(d.fecha)}</td>
                  <td>
                    #{d.numeroVenta} · {d.tipo === 'CANCELACION' ? 'Cancelación' : 'Devolución'}
                  </td>
                  <td className="historial-ventas__detalle" title={d.motivo}>
                    {d.motivo}
                  </td>
                  <td>
                    {NOMBRE_METODO_PAGO[d.metodoPago]}
                    {!d.reintegroEntregado && <span className="reintegro reintegro--pendiente historial-ventas__estado">Pendiente</span>}
                  </td>
                  <td>− {formatearDinero(d.importeCentavos)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {hayMas && (
        <button type="button" className="boton boton--secundario boton--chico historial-ventas__mas" disabled={cargando} onClick={() => void anteriores()}>
          {cargando ? 'Cargando…' : 'Ver anteriores'}
        </button>
      )}
      {detalle !== null && (
        <ModalDetalleVenta ventaId={detalle} alCerrar={() => setDetalle(null)} alCambiar={() => setVersion((v) => v + 1)} />
      )}
    </div>
  );
}
