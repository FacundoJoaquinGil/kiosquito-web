/**
 * Activar con la clave de licencia o empezar la prueba gratis de 7 días.
 * Las dos cosas necesitan Internet una sola vez; después Kiosquito funciona sin conexión.
 */
import { useState, type FormEvent } from 'react';

import type { EstadoLicencia } from '../../../shared/modelos';
import { llamar, mensajeDeError } from '../../api/llamar';
import { Aviso, Campo } from '../../ui/Formulario';
import './licencia.css';

interface Props {
  alCambiar: (estado: EstadoLicencia) => void;
  /** La prueba se ofrece solo si esta PC nunca tuvo licencia ni prueba guardada. */
  ofrecerPrueba: boolean;
}

export default function FormularioActivacion({ alCambiar, ofrecerPrueba }: Props) {
  const [clave, setClave] = useState('');
  const [email, setEmail] = useState('');
  const [errorClave, setErrorClave] = useState<string | null>(null);
  const [errorEmail, setErrorEmail] = useState<string | null>(null);
  const [enviando, setEnviando] = useState<'clave' | 'prueba' | null>(null);

  async function activar(evento: FormEvent) {
    evento.preventDefault();
    if (clave.trim() === '') {
      setErrorClave('Escribí la clave de licencia que recibiste por email.');
      return;
    }
    setEnviando('clave');
    setErrorClave(null);
    try {
      alCambiar(await llamar(window.kiosquito.licencia.activar({ clave })));
    } catch (problema) {
      setErrorClave(mensajeDeError(problema));
    } finally {
      setEnviando(null);
    }
  }

  async function probar(evento: FormEvent) {
    evento.preventDefault();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim())) {
      setErrorEmail('Escribí un email válido.');
      return;
    }
    setEnviando('prueba');
    setErrorEmail(null);
    try {
      alCambiar(await llamar(window.kiosquito.licencia.probar({ email })));
    } catch (problema) {
      setErrorEmail(mensajeDeError(problema));
    } finally {
      setEnviando(null);
    }
  }

  return (
    <div className={`activacion${ofrecerPrueba ? '' : ' activacion--una'}`}>
      <form className="activacion__opcion" onSubmit={(e) => void activar(e)} noValidate>
        <h2>Tengo una licencia</h2>
        <p>Escribí la clave que recibiste al comprar. Cada licencia sirve para una sola computadora.</p>
        <Campo
          etiqueta="Clave de licencia"
          obligatorio
          valor={clave}
          alCambiar={(v) => {
            setClave(v);
            setErrorClave(null);
          }}
          error={errorClave ?? undefined}
          placeholder="KQ-XXXXX-XXXXX-XXXXX-XXXXX"
          spellCheck={false}
          autoComplete="off"
          name="clave-licencia"
        />
        <button type="submit" className="boton boton--primario" disabled={enviando !== null}>
          {enviando === 'clave' ? 'Activando…' : 'Activar licencia'}
        </button>
      </form>

      {ofrecerPrueba && (
        <form className="activacion__opcion" onSubmit={(e) => void probar(e)} noValidate>
          <h2>Probar gratis 7 días</h2>
          <p>Con todas las funciones. Si después comprás, seguís con todo lo que cargaste.</p>
          <Campo
            etiqueta="Tu email"
            obligatorio
            type="email"
            valor={email}
            alCambiar={(v) => {
              setEmail(v);
              setErrorEmail(null);
            }}
            error={errorEmail ?? undefined}
            placeholder="nombre@ejemplo.com"
            autoComplete="email"
            name="email-prueba"
          />
          <button type="submit" className="boton boton--secundario" disabled={enviando !== null}>
            {enviando === 'prueba' ? 'Pidiendo la prueba…' : 'Empezar la prueba'}
          </button>
        </form>
      )}

      <Aviso tipo="info">
        Hace falta Internet una sola vez (podés compartir la conexión del celular). Después Kiosquito funciona sin
        conexión.
      </Aviso>
    </div>
  );
}
