/** Historial de cierres de caja (solo el propietario): de a 20, con detalle de cada sesión. */
import { useEffect, useState } from 'react';

import { formatearDinero } from '../../../../shared/dinero';
import type { SesionCaja } from '../../../../shared/modelos';
import { llamar, mensajeDeError } from '../../../api/llamar';
import { Aviso } from '../../../ui/Formulario';
import Modal from '../../../ui/Modal';
import { fechaHoraCorta } from '../../../ui/texto';
import MovimientosSesion from './MovimientosSesion';
import ResumenSesion, { textoDiferencia } from './ResumenSesion';

const POR_PAGINA = 20;

export default function HistorialCierres({ version }: { version: number }) {
  const [sesiones, setSesiones] = useState<SesionCaja[]>([]);
  const [hayMas, setHayMas] = useState(false);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [detalle, setDetalle] = useState<SesionCaja | null>(null);

  useEffect(() => {
    let vigente = true;
    llamar(window.kiosquito.caja.historial({ limite: POR_PAGINA })).then(
      (pagina) => {
        if (!vigente) return;
        setSesiones(pagina.sesiones);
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
    const antesDe = sesiones.at(-1)?.id;
    if (antesDe === undefined) return;
    setCargando(true);
    try {
      const pagina = await llamar(window.kiosquito.caja.historial({ antesDe, limite: POR_PAGINA }));
      setSesiones((actuales) => [...actuales, ...pagina.sesiones]);
      setHayMas(pagina.hayMas);
    } catch (problema) {
      setError(mensajeDeError(problema));
    } finally {
      setCargando(false);
    }
  }

  return (
    <section className="caja-seccion" aria-label="Historial de cierres">
      <header className="caja-seccion__encabezado">
        <h2>Historial de cierres</h2>
        <p>Cada cierre queda guardado tal como se hizo. Solo lo ves vos.</p>
      </header>
      {error && <Aviso tipo="error">{error}</Aviso>}
      {!cargando && sesiones.length === 0 && !error && <p className="caja-vacio">Todavía no se cerró ninguna caja.</p>}
      {sesiones.length > 0 && (
        <div className="caja-tabla-contenedor">
          <table className="caja-tabla">
            <thead>
              <tr>
                <th>Apertura</th>
                <th>Cierre</th>
                <th>Al abrir</th>
                <th>Esperado</th>
                <th>Contado</th>
                <th>Diferencia</th>
              </tr>
            </thead>
            <tbody>
              {sesiones.map((s) => {
                const diferencia = s.diferenciaCentavos ?? 0;
                return (
                  <tr key={s.id} tabIndex={0} onClick={() => setDetalle(s)} onKeyDown={(e) => e.key === 'Enter' && setDetalle(s)}>
                    <td>{fechaHoraCorta(s.abiertaEn)}</td>
                    <td>{s.cerradaEn ? fechaHoraCorta(s.cerradaEn) : '—'}</td>
                    <td>{formatearDinero(s.montoInicialCentavos)}</td>
                    <td>{formatearDinero(s.esperadoCentavos)}</td>
                    <td>{formatearDinero(s.contadoCentavos ?? 0)}</td>
                    <td className={`caja-diferencia--${diferencia === 0 ? 'cero' : diferencia > 0 ? 'sobra' : 'falta'}`}>
                      {textoDiferencia(diferencia)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {hayMas && (
        <button type="button" className="boton boton--secundario boton--chico caja-movimientos__mas" disabled={cargando} onClick={() => void anteriores()}>
          {cargando ? 'Cargando…' : 'Ver cierres anteriores'}
        </button>
      )}
      {detalle && (
        <Modal
          etiqueta="Cierre de caja"
          titulo={`Caja del ${fechaHoraCorta(detalle.abiertaEn)}`}
          ancho="amplio"
          alCerrar={() => setDetalle(null)}
          pie={
            <button type="button" className="boton boton--primario" onClick={() => setDetalle(null)}>
              Cerrar
            </button>
          }
        >
          <ResumenSesion sesion={detalle} />
          <h3 className="caja-subtitulo">Movimientos</h3>
          <MovimientosSesion sesionId={detalle.id} />
        </Modal>
      )}
    </section>
  );
}
