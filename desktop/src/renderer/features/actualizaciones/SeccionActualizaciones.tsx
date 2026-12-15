/**
 * Ajustes › Actualizaciones (propietario). Kiosquito solo busca; descargar e instalar lo decide
 * el propietario. Antes de instalar se hace una copia de los datos.
 */
import { useEffect, useState } from 'react';

import type { EstadoActualizaciones } from '../../../shared/modelos';
import { llamar, mensajeDeError } from '../../api/llamar';
import { fechaHoraCorta } from '../../ui/texto';
import { Aviso } from '../../ui/Formulario';
import Seccion from '../configuracion/Seccion';
import { tamanoLegible } from '../respaldos/formato';
import './actualizaciones.css';

export default function SeccionActualizaciones() {
  const [estado, setEstado] = useState<EstadoActualizaciones | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmando, setConfirmando] = useState(false);
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    let vigente = true;
    window.kiosquito.actualizaciones.estado().then(
      (r) => {
        if (vigente && r.ok) setEstado(r.datos);
      },
      () => undefined,
    );
    return () => {
      vigente = false;
    };
  }, []);

  // Mientras descarga, se consulta el progreso.
  const descargando = estado?.fase === 'DESCARGANDO';
  useEffect(() => {
    if (!descargando) return;
    const intervalo = window.setInterval(() => {
      window.kiosquito.actualizaciones.estado().then(
        (r) => {
          if (r.ok) setEstado(r.datos);
        },
        () => undefined,
      );
    }, 700);
    return () => window.clearInterval(intervalo);
  }, [descargando]);

  async function accion(llamada: () => Promise<EstadoActualizaciones>) {
    setOcupado(true);
    setError(null);
    try {
      setEstado(await llamada());
    } catch (problema) {
      setError(mensajeDeError(problema));
    } finally {
      setOcupado(false);
      setConfirmando(false);
    }
  }

  if (!estado) return null;
  const { fase, disponible, ultimoResultado } = estado;
  return (
    <Seccion
      titulo="Actualizaciones"
      detalle="Kiosquito avisa cuando hay una versión nueva. Nunca se descarga ni se instala sola: lo decidís vos."
    >
      <div className="configuracion__formulario">
        {ultimoResultado?.tipo === 'ACTUALIZADA' && (
          <Aviso tipo="exito">
            Kiosquito se actualizó de la versión {ultimoResultado.desde} a la {ultimoResultado.hacia} el {fechaHoraCorta(ultimoResultado.en)}.
          </Aviso>
        )}
        {ultimoResultado?.tipo === 'FALLIDA' && (
          <Aviso tipo="error">
            No se completó la actualización a la versión {ultimoResultado.hacia}: seguís con la {ultimoResultado.desde}, con todos tus datos. Podés
            intentar instalarla de nuevo.
          </Aviso>
        )}

        <div className="actualizaciones__estado">
          <div>
            <strong data-prueba="version-actual">Versión instalada: {estado.versionActual}</strong>
            <span>
              {fase === 'SIN_SERVIDOR'
                ? 'Esta compilación no tiene configurado el servidor de actualizaciones.'
                : fase === 'AL_DIA'
                  ? 'Tenés la última versión.'
                  : fase === 'SIN_BUSCAR'
                    ? 'Todavía no se buscaron actualizaciones.'
                    : `Hay una versión nueva: ${disponible?.version ?? ''}.`}
              {estado.ultimaBusqueda && ` Última búsqueda: ${fechaHoraCorta(estado.ultimaBusqueda)}.`}
            </span>
          </div>
          {fase !== 'SIN_SERVIDOR' && (
            <button
              type="button"
              className="boton boton--secundario"
              onClick={() => void accion(() => llamar(window.kiosquito.actualizaciones.buscar()))}
              disabled={ocupado || fase === 'DESCARGANDO' || fase === 'INSTALANDO'}
            >
              Buscar actualizaciones
            </button>
          )}
        </div>

        {disponible && (
          <div className="actualizaciones__nueva" data-prueba="actualizacion-disponible">
            <h3>
              Versión {disponible.version}
              <span>
                {tamanoLegible(disponible.tamanoBytes)} · publicada el {fechaHoraCorta(disponible.publicada)}
              </span>
            </h3>
            <p className="actualizaciones__notas">{disponible.notas}</p>

            {fase === 'DISPONIBLE' && (
              <button
                type="button"
                className="boton boton--primario"
                onClick={() => void accion(() => llamar(window.kiosquito.actualizaciones.descargar()))}
                disabled={ocupado}
              >
                Descargar
              </button>
            )}

            {fase === 'DESCARGANDO' && (
              <div className="actualizaciones__progreso" role="progressbar" aria-valuenow={Math.round((estado.progreso ?? 0) * 100)}>
                <div style={{ width: `${Math.round((estado.progreso ?? 0) * 100)}%` }} />
                <span>Descargando… {Math.round((estado.progreso ?? 0) * 100)}%</span>
              </div>
            )}

            {fase === 'DESCARGADA' && !confirmando && (
              <button type="button" className="boton boton--primario" onClick={() => setConfirmando(true)}>
                Instalar ahora
              </button>
            )}

            {fase === 'DESCARGADA' && confirmando && (
              <div className="actualizaciones__confirmar">
                <p>
                  Antes de instalar se hace una copia de seguridad de los datos. Después Kiosquito se cierra, se instala la versión{' '}
                  {disponible.version} y vuelve a abrirse solo. Tarda uno o dos minutos: conviene hacerlo sin clientes esperando.
                </p>
                <div className="configuracion__pie">
                  <button type="button" className="boton boton--secundario" onClick={() => setConfirmando(false)} disabled={ocupado}>
                    Ahora no
                  </button>
                  <button
                    type="button"
                    className="boton boton--primario"
                    onClick={() => void accion(() => llamar(window.kiosquito.actualizaciones.instalar()))}
                    disabled={ocupado}
                  >
                    {ocupado ? 'Haciendo la copia…' : 'Hacer la copia e instalar'}
                  </button>
                </div>
              </div>
            )}

            {fase === 'INSTALANDO' && (
              <Aviso tipo="info">Copia hecha. Kiosquito se va a cerrar para instalar la versión {disponible.version} y vuelve a abrirse solo.</Aviso>
            )}
          </div>
        )}

        {(error ?? estado.error) && <Aviso tipo="error">{error ?? estado.error}</Aviso>}
      </div>
    </Seccion>
  );
}
