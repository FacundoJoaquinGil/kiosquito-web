/**
 * Historial de movimientos de un producto, del más nuevo al más viejo, de a 20.
 * Solo lectura: los movimientos no se editan. El propietario puede corregir
 * ingresos y ajustes (se agrega una corrección, el original queda igual).
 */
import { useEffect, useState } from 'react';

import { formatearCantidad } from '../../../../shared/dinero';
import { NOMBRE_MOVIMIENTO_STOCK, type MovimientoStock, type Producto } from '../../../../shared/modelos';
import { llamar, mensajeDeError } from '../../../api/llamar';
import { Aviso } from '../../../ui/Formulario';
import { fechaHoraCorta } from '../../../ui/texto';

const POR_PAGINA = 20;

interface Props {
  producto: Producto;
  /** Cambia cada vez que se registra un movimiento, para recargar. */
  version: number;
  puedeCorregir: boolean;
  alCorregir: (movimiento: MovimientoStock) => void;
}

export default function HistorialMovimientos({ producto, version, puedeCorregir, alCorregir }: Props) {
  const [movimientos, setMovimientos] = useState<MovimientoStock[]>([]);
  const [hayMas, setHayMas] = useState(false);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Primera página: al abrir y después de cada movimiento registrado.
  useEffect(() => {
    let vigente = true;
    llamar(window.kiosquito.stock.movimientos({ productoId: producto.id, limite: POR_PAGINA })).then(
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
  }, [producto.id, version]);

  async function cargarAnteriores() {
    const antesDe = movimientos.at(-1)?.id;
    if (antesDe === undefined) return;
    setCargando(true);
    try {
      const pagina = await llamar(window.kiosquito.stock.movimientos({ productoId: producto.id, antesDe, limite: POR_PAGINA }));
      setMovimientos((actuales) => [...actuales, ...pagina.movimientos]);
      setHayMas(pagina.hayMas);
    } catch (problema) {
      setError(mensajeDeError(problema));
    } finally {
      setCargando(false);
    }
  }

  const cantidad = (milesimas: number) => formatearCantidad(Math.abs(milesimas), producto.unidadVenta);
  const fechaDe = (id: number | null) => movimientos.find((m) => m.id === id)?.fecha;

  return (
    <section className="detalle-seccion historial" aria-label="Historial de movimientos">
      <h3>Historial de movimientos</h3>
      {error && <Aviso tipo="error">{error}</Aviso>}
      {!cargando && movimientos.length === 0 && !error && (
        <p className="historial__vacio">Todavía no tiene movimientos. El primero aparece al ingresar mercadería.</p>
      )}
      {movimientos.length > 0 && (
        <ol className="historial__lista">
          {movimientos.map((movimiento) => {
            const entra = movimiento.cantidadMilesimas > 0;
            const corregido =
              movimiento.cantidadEfectivaMilesimas !== null &&
              movimiento.cantidadEfectivaMilesimas !== movimiento.cantidadMilesimas;
            const corregible =
              puedeCorregir && !producto.eliminado && (movimiento.tipo === 'INGRESO' || movimiento.tipo === 'AJUSTE_MANUAL');
            const fechaCorregido = fechaDe(movimiento.referenciaId);
            return (
              <li key={movimiento.id} className="historial__item">
                <div className="historial__principal">
                  <strong>{NOMBRE_MOVIMIENTO_STOCK[movimiento.tipo]}</strong>
                  <span className="historial__meta">
                    {fechaHoraCorta(movimiento.fecha)} · {movimiento.rol === 'OWNER' ? 'Propietario' : 'Empleado'}
                  </span>
                  {movimiento.motivo && <span className="historial__motivo">{movimiento.motivo}</span>}
                  {movimiento.tipo === 'CORRECCION' && (
                    <span className="historial__motivo">
                      Corrige el movimiento {fechaCorregido ? `del ${fechaHoraCorta(fechaCorregido)}` : `n.º ${movimiento.referenciaId}`}
                    </span>
                  )}
                  {corregido && (
                    <span className="historial__corregido">
                      Corregido: vale {movimiento.cantidadEfectivaMilesimas! > 0 ? '+' : '−'}
                      {cantidad(movimiento.cantidadEfectivaMilesimas!)}
                    </span>
                  )}
                </div>
                <div className="historial__numeros">
                  <span className={`historial__cantidad historial__cantidad--${entra ? 'entra' : 'sale'}`}>
                    {entra ? '+' : '−'}
                    {cantidad(movimiento.cantidadMilesimas)}
                  </span>
                  <span className="historial__saldo">
                    Saldo {formatearCantidad(movimiento.stockResultanteMilesimas, producto.unidadVenta)}
                  </span>
                  {corregible && (
                    <button type="button" className="boton boton--enlace historial__corregir" onClick={() => alCorregir(movimiento)}>
                      Corregir
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      )}
      {hayMas && (
        <button
          type="button"
          className="boton boton--secundario boton--chico historial__mas"
          disabled={cargando}
          onClick={() => void cargarAnteriores()}
        >
          {cargando ? 'Cargando…' : 'Ver movimientos anteriores'}
        </button>
      )}
    </section>
  );
}
