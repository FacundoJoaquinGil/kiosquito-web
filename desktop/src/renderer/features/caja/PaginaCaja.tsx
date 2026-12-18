/**
 * Caja: abrir, registrar ingresos y egresos, cerrar con arqueo.
 * Solo efectivo físico; una caja puede quedar abierta varios días.
 * El propietario ve además el historial de cierres.
 */
import { useState } from 'react';

import { formatearDinero } from '../../../shared/dinero';
import type { SesionCaja } from '../../../shared/modelos';
import { llamar, mensajeDeError } from '../../api/llamar';
import { useDatos } from '../../api/useDatos';
import { esPropietario, useSesion } from '../../app/sesion/contexto';
import { AvisoCargando, Bloque } from '../../ui/Esqueleto';
import { Aviso } from '../../ui/Formulario';
import { fechaHoraCorta } from '../../ui/texto';
import FormularioApertura from './componentes/FormularioApertura';
import HistorialCierres from './componentes/HistorialCierres';
import ModalCierre from './componentes/ModalCierre';
import ModalMovimientoCaja from './componentes/ModalMovimientoCaja';
import MovimientosSesion from './componentes/MovimientosSesion';
import './caja.css';

const consultarEstado = () => llamar(window.kiosquito.caja.estado());

export default function PaginaCaja() {
  const { perfil } = useSesion();
  const propietario = esPropietario(perfil);
  const estado = useDatos<{ sesion: SesionCaja | null }>(consultarEstado, { sesion: null });
  const [movimiento, setMovimiento] = useState<'INGRESO' | 'EGRESO' | null>(null);
  const [cerrando, setCerrando] = useState(false);
  const [version, setVersion] = useState(0);
  const [aviso, setAviso] = useState<string | null>(null);
  const sesion = estado.datos.sesion;

  function actualizar(texto?: string) {
    estado.recargar();
    setVersion((v) => v + 1);
    setAviso(texto ?? null);
  }

  return (
    <main className="caja">
      <header className="caja__encabezado">
        <div>
          <h1>Caja</h1>
          <p>Solo efectivo: tarjeta y transferencia no pasan por la caja.</p>
        </div>
        {sesion && (
          <div className="caja__acciones">
            <button type="button" className="boton boton--secundario" onClick={() => setMovimiento('INGRESO')}>
              + Ingreso
            </button>
            <button type="button" className="boton boton--secundario" onClick={() => setMovimiento('EGRESO')}>
              − Egreso
            </button>
            <button type="button" className="boton boton--primario" onClick={() => setCerrando(true)}>
              Cerrar caja
            </button>
          </div>
        )}
      </header>

      {estado.error !== null && <Aviso tipo="error">{mensajeDeError(estado.error)}</Aviso>}
      {aviso && <Aviso tipo="exito">{aviso}</Aviso>}

      {estado.cargando && sesion === null && (
        <section className="caja-tarjetas" aria-busy="true">
          <AvisoCargando />
          {['55%', '45%', '60%', '40%', '40%'].map((ancho, indice) => (
            <div key={indice} className={`caja-tarjeta esqueleto-contenedor${indice === 0 ? ' caja-tarjeta--destacada' : ''}`} aria-hidden="true">
              <Bloque ancho="60%" />
              <Bloque ancho={ancho} variante="cifra" />
            </div>
          ))}
        </section>
      )}

      {!estado.cargando && sesion === null && (
        <section className="caja-seccion caja-cerrada">
          <header className="caja-seccion__encabezado">
            <h2>La caja está cerrada</h2>
            <p>Abrila para cobrar en efectivo y registrar ingresos o egresos.</p>
          </header>
          <FormularioApertura alAbrir={() => actualizar('Caja abierta.')} />
        </section>
      )}

      {sesion && (
        <>
          <section className="caja-tarjetas" aria-label="Resumen de la caja abierta">
            <div className="caja-tarjeta caja-tarjeta--destacada">
              <span>Efectivo esperado</span>
              <strong>{formatearDinero(sesion.esperadoCentavos)}</strong>
              <small>
                Abierta el {fechaHoraCorta(sesion.abiertaEn)} por {sesion.abiertaPor === 'OWNER' ? 'Propietario' : 'Empleado'}
              </small>
            </div>
            <div className="caja-tarjeta">
              <span>Al abrir</span>
              <strong>{formatearDinero(sesion.montoInicialCentavos)}</strong>
            </div>
            <div className="caja-tarjeta">
              <span>Ventas en efectivo</span>
              <strong>{formatearDinero(sesion.totales.ventasEfectivoCentavos)}</strong>
            </div>
            <div className="caja-tarjeta">
              <span>Ingresos</span>
              <strong className="caja-tarjeta--entra">+ {formatearDinero(sesion.totales.ingresosCentavos)}</strong>
            </div>
            <div className="caja-tarjeta">
              <span>Egresos</span>
              <strong className="caja-tarjeta--sale">− {formatearDinero(sesion.totales.egresosCentavos)}</strong>
            </div>
          </section>

          <section className="caja-seccion" aria-label="Movimientos de la caja abierta">
            <header className="caja-seccion__encabezado">
              <h2>Movimientos de esta caja</h2>
              <p>Los movimientos no se editan ni se borran: un error se compensa con otro movimiento.</p>
            </header>
            <MovimientosSesion sesionId={sesion.id} version={version} />
          </section>
        </>
      )}

      {propietario && <HistorialCierres version={version} />}

      {movimiento && sesion && (
        <ModalMovimientoCaja
          tipo={movimiento}
          sesion={sesion}
          alCerrar={() => setMovimiento(null)}
          alRegistrar={() => {
            setMovimiento(null);
            actualizar(movimiento === 'INGRESO' ? 'Ingreso registrado.' : 'Egreso registrado.');
          }}
        />
      )}
      {cerrando && sesion && (
        <ModalCierre
          sesion={sesion}
          alCerrar={() => setCerrando(false)}
          alTerminar={() => {
            setCerrando(false);
            actualizar('Caja cerrada.');
          }}
        />
      )}
    </main>
  );
}
