/** Movimientos de una sesión de caja, del más nuevo al más viejo, de a 30. Solo lectura. */
import { useEffect, useState } from 'react';

import { formatearDinero } from '../../../../shared/dinero';
import { NOMBRE_MOVIMIENTO_CAJA, type MovimientoCaja } from '../../../../shared/modelos';
import { llamar, mensajeDeError } from '../../../api/llamar';
import { Aviso } from '../../../ui/Formulario';
import { fechaHoraCorta } from '../../../ui/texto';

const POR_PAGINA = 30;

export default function MovimientosSesion({ sesionId, version = 0 }: { sesionId: number; version?: number }) {
  const [movimientos, setMovimientos] = useState<MovimientoCaja[]>([]);
  const [hayMas, setHayMas] = useState(false);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let vigente = true;
    llamar(window.kiosquito.caja.movimientos({ sesionId, limite: POR_PAGINA })).then(
      (pagina) => {
        if (!vigente) return;
        setMovimientos(pagina.movimientos);
        setHayMas(pagina.hayMas);
        setError(null);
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
  }, [sesionId, version]);

  async function anteriores() {
    const antesDe = movimientos.at(-1)?.id;
    if (antesDe === undefined) return;
    setCargando(true);
    try {
      const pagina = await llamar(window.kiosquito.caja.movimientos({ sesionId, antesDe, limite: POR_PAGINA }));
      setMovimientos((actuales) => [...actuales, ...pagina.movimientos]);
      setHayMas(pagina.hayMas);
    } catch (problema) {
      setError(mensajeDeError(problema));
    } finally {
      setCargando(false);
    }
  }

  if (error) return <Aviso tipo="error">{error}</Aviso>;
  if (!cargando && movimientos.length === 0) {
    return <p className="caja-vacio">Todavía no hay movimientos en esta caja.</p>;
  }
  return (
    <div className="caja-movimientos">
      <ol className="caja-movimientos__lista">
        {movimientos.map((m) => (
          <li key={m.id} className="caja-movimientos__item">
            <div className="caja-movimientos__principal">
              <strong>{m.descripcion ?? NOMBRE_MOVIMIENTO_CAJA[m.tipo]}</strong>
              <span>
                {NOMBRE_MOVIMIENTO_CAJA[m.tipo]} · {fechaHoraCorta(m.fecha)} · {m.rol === 'OWNER' ? 'Propietario' : 'Empleado'}
              </span>
            </div>
            <span className={`caja-movimientos__importe caja-movimientos__importe--${m.importeCentavos > 0 ? 'entra' : 'sale'}`}>
              {m.importeCentavos > 0 ? '+ ' : '− '}
              {formatearDinero(Math.abs(m.importeCentavos))}
            </span>
          </li>
        ))}
      </ol>
      {hayMas && (
        <button type="button" className="boton boton--secundario boton--chico caja-movimientos__mas" disabled={cargando} onClick={() => void anteriores()}>
          {cargando ? 'Cargando…' : 'Ver movimientos anteriores'}
        </button>
      )}
    </div>
  );
}
