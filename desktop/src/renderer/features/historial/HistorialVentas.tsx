/** Historial de ventas (Administración, propietario): de a 30, del más nuevo al más viejo. */
import { useEffect, useState } from 'react';

import { formatearDinero } from '../../../shared/dinero';
import { NOMBRE_ESTADO_VENTA, NOMBRE_METODO_PAGO, type ResumenVenta } from '../../../shared/modelos';
import { llamar, mensajeDeError } from '../../api/llamar';
import { Aviso } from '../../ui/Formulario';
import { fechaHoraCorta } from '../../ui/texto';
import ModalDetalleVenta from './componentes/ModalDetalleVenta';
import './componentes/detalleVenta.css';

const POR_PAGINA = 30;

export default function HistorialVentas() {
  const [ventas, setVentas] = useState<ResumenVenta[]>([]);
  const [hayMas, setHayMas] = useState(false);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [detalle, setDetalle] = useState<number | null>(null);

  useEffect(() => {
    let vigente = true;
    llamar(window.kiosquito.ventas.listar({ limite: POR_PAGINA })).then(
      (pagina) => {
        if (!vigente) return;
        setVentas(pagina.ventas);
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
  }, []);

  async function anteriores() {
    const antesDe = ventas.at(-1)?.id;
    if (antesDe === undefined) return;
    setCargando(true);
    try {
      const pagina = await llamar(window.kiosquito.ventas.listar({ antesDe, limite: POR_PAGINA }));
      setVentas((actuales) => [...actuales, ...pagina.ventas]);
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
      {!cargando && ventas.length === 0 && !error && <p className="caja-vacio">Todavía no hay ventas.</p>}
      {ventas.length > 0 && (
        <div className="historial-ventas__contenedor">
          <table className="historial-ventas__tabla">
            <thead>
              <tr>
                <th>N.º</th>
                <th>Fecha</th>
                <th>Productos</th>
                <th>Pago</th>
                <th>Total</th>
              </tr>
            </thead>
            <tbody>
              {ventas.map((venta) => (
                <tr
                  key={venta.id}
                  tabIndex={0}
                  onClick={() => setDetalle(venta.id)}
                  onKeyDown={(e) => e.key === 'Enter' && setDetalle(venta.id)}
                >
                  <td>{venta.numero}</td>
                  <td>{fechaHoraCorta(venta.fecha)}</td>
                  <td className="historial-ventas__detalle" title={venta.detalle}>
                    {venta.detalle}
                  </td>
                  <td>
                    {NOMBRE_METODO_PAGO[venta.metodoPago]}
                    {venta.estado !== 'COMPLETADA' && (
                      <span className={`estado-venta estado-venta--${venta.estado.toLowerCase()} historial-ventas__estado`}>
                        {NOMBRE_ESTADO_VENTA[venta.estado]}
                      </span>
                    )}
                  </td>
                  <td>{formatearDinero(venta.totalCentavos)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {hayMas && (
        <button type="button" className="boton boton--secundario boton--chico historial-ventas__mas" disabled={cargando} onClick={() => void anteriores()}>
          {cargando ? 'Cargando…' : 'Ver ventas anteriores'}
        </button>
      )}
      {detalle !== null && (
        <ModalDetalleVenta
          ventaId={detalle}
          alCerrar={() => setDetalle(null)}
          alCambiar={() =>
            void llamar(window.kiosquito.ventas.listar({ limite: Math.max(ventas.length, POR_PAGINA) })).then((pagina) => {
              setVentas(pagina.ventas);
              setHayMas(pagina.hayMas);
            })
          }
        />
      )}
    </div>
  );
}
