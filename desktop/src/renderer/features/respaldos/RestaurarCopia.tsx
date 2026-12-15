/**
 * Restaurar una copia: elegir el archivo, ver de qué fecha es, escribir la contraseña de las
 * copias (o la clave de recuperación) y confirmar. Se usa en Ajustes y en el asistente inicial.
 * El proceso principal descifra, comprueba y deja todo listo; la app se reinicia para aplicarla.
 */
import { useState, type FormEvent } from 'react';

import type { InfoCopia } from '../../../shared/modelos';
import { llamar, mensajeDeError } from '../../api/llamar';
import { fechaHoraCorta } from '../../ui/texto';
import { Aviso, CampoContrasena, CasillaVerificacion } from '../../ui/Formulario';
import { NOMBRES_TIPO, tamanoLegible } from './formato';
import '../configuracion/configuracion.css';
import './respaldos.css';

interface Props {
  /** En el asistente inicial no hay datos que perder: cambia el texto de la confirmación. */
  enAsistente?: boolean;
}

export default function RestaurarCopia({ enAsistente = false }: Props) {
  const [copia, setCopia] = useState<InfoCopia | null>(null);
  const [credencial, setCredencial] = useState('');
  const [confirmada, setConfirmada] = useState(enAsistente);
  const [error, setError] = useState<string | null>(null);
  const [errorCredencial, setErrorCredencial] = useState<string | null>(null);
  const [estado, setEstado] = useState<'eligiendo' | 'listo' | 'restaurando' | 'reiniciando'>('listo');

  async function elegir() {
    setEstado('eligiendo');
    setError(null);
    try {
      const info = await llamar(window.kiosquito.respaldos.elegirArchivo());
      if (info) {
        setCopia(info);
        setCredencial('');
        setErrorCredencial(null);
      }
    } catch (problema) {
      setError(mensajeDeError(problema));
    } finally {
      setEstado('listo');
    }
  }

  async function restaurar(evento: FormEvent) {
    evento.preventDefault();
    if (credencial.trim() === '') {
      setErrorCredencial('Escribí la contraseña de las copias o la clave de recuperación.');
      return;
    }
    if (!confirmada) {
      setError('Marcá la casilla para confirmar que se reemplazan los datos.');
      return;
    }
    setEstado('restaurando');
    setError(null);
    setErrorCredencial(null);
    try {
      await llamar(window.kiosquito.respaldos.restaurar({ credencial }));
      setEstado('reiniciando');
    } catch (problema) {
      const mensaje = mensajeDeError(problema);
      if (/contraseña|clave/i.test(mensaje)) setErrorCredencial(mensaje);
      else setError(mensaje);
      setEstado('listo');
    }
  }

  if (estado === 'reiniciando') {
    return (
      <div className="copias__reinicio" role="status">
        <strong>Copia restaurada y comprobada.</strong>
        <span>Kiosquito se está reiniciando para abrir los datos de la copia. Después, ingresá con las contraseñas que tenías en esa copia.</span>
      </div>
    );
  }

  return (
    <div className="configuracion__formulario">
      {!copia ? (
        <div className="copias__fila">
          <p className="copias__texto">
            Elegí el archivo <strong>.kqb</strong> de la copia (por ejemplo, en el pendrive).
          </p>
          <button type="button" className="boton boton--secundario" onClick={() => void elegir()} disabled={estado === 'eligiendo'}>
            {estado === 'eligiendo' ? 'Abriendo…' : 'Elegir copia…'}
          </button>
        </div>
      ) : (
        <form className="configuracion__formulario" onSubmit={(e) => void restaurar(e)} noValidate>
          <dl className="copias__ficha" aria-label="Copia elegida">
            <div>
              <dt>Copia del</dt>
              <dd data-prueba="copia-fecha">{fechaHoraCorta(copia.creada)}</dd>
            </div>
            <div>
              <dt>Comercio</dt>
              <dd>{copia.comercio ?? '—'}</dd>
            </div>
            <div>
              <dt>Tipo</dt>
              <dd>{NOMBRES_TIPO[copia.tipo]}</dd>
            </div>
            <div>
              <dt>Tamaño de los datos</dt>
              <dd>{tamanoLegible(copia.tamanoBytes)}</dd>
            </div>
            <div className="copias__ficha-archivo">
              <dt>Archivo</dt>
              <dd>{copia.archivo}</dd>
            </div>
          </dl>
          <CampoContrasena
            etiqueta="Contraseña de las copias o clave de recuperación"
            autoComplete="current-password"
            nombre="credencial-copia"
            valor={credencial}
            alCambiar={(v) => {
              setCredencial(v);
              setErrorCredencial(null);
            }}
            error={errorCredencial ?? undefined}
            ayuda="La que estaba configurada cuando se hizo esa copia."
          />
          {!enAsistente && (
            <CasillaVerificacion
              etiqueta="Entiendo que se reemplazan todos los datos de esta computadora por los de la copia"
              detalle="Antes de reemplazar nada, Kiosquito guarda una copia de los datos actuales."
              marcada={confirmada}
              alCambiar={(v) => {
                setConfirmada(v);
                setError(null);
              }}
            />
          )}
          {error && <Aviso tipo="error">{error}</Aviso>}
          <div className="configuracion__pie">
            <button type="button" className="boton boton--secundario" onClick={() => void elegir()} disabled={estado !== 'listo'}>
              Elegir otra
            </button>
            <button type="submit" className="boton boton--primario" disabled={estado !== 'listo'}>
              {estado === 'restaurando' ? 'Descifrando y comprobando…' : 'Restaurar esta copia'}
            </button>
          </div>
        </form>
      )}
      {!copia && error && <Aviso tipo="error">{error}</Aviso>}
    </div>
  );
}
