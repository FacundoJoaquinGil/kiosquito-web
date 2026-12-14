import { useState, type FormEvent } from 'react';

import { llamar, mensajeDeError } from '../../api/llamar';
import { useSesion } from '../../app/sesion/contexto';
import { Aviso, CampoContrasena } from '../../ui/Formulario';
import Seccion from './Seccion';

/**
 * Genera un código de recuperación nuevo (si se perdió el papel). Pide la contraseña:
 * quien encuentre la sesión abierta no debería poder llevarse un código válido.
 */
export default function SeccionCodigo() {
  const { perfil } = useSesion();
  const [contrasena, setContrasena] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [generando, setGenerando] = useState(false);
  const [codigo, setCodigo] = useState<string | null>(null);

  async function generar(evento: FormEvent) {
    evento.preventDefault();
    if (contrasena === '') {
      setError('Escribí tu contraseña para confirmar.');
      return;
    }
    setGenerando(true);
    setError(null);
    try {
      const respuesta = await llamar(window.kiosquito.acceso.nuevoCodigo({ contrasena }));
      setContrasena('');
      setCodigo(respuesta.codigoRecuperacion);
    } catch (problema) {
      setError(mensajeDeError(problema));
    } finally {
      setGenerando(false);
    }
  }

  return (
    <Seccion
      titulo="Código de recuperación"
      detalle="Si perdiste el código impreso, generá uno nuevo. El anterior deja de servir en ese momento."
    >
      {codigo ? (
        <div className="configuracion__formulario">
          <section className="codigo__hoja" aria-label="Código de recuperación">
            <p className="codigo__titulo-impresion">Kiosquito · Código de recuperación del propietario</p>
            <p className="codigo__valor">{codigo}</p>
            <p className="codigo__detalle">{perfil.comercio}</p>
          </section>
          <Aviso tipo="info">Se muestra solo ahora. Imprimilo o anotalo y guardalo lejos de la computadora.</Aviso>
          <div className="configuracion__pie">
            <button type="button" className="boton boton--secundario" onClick={() => window.print()}>
              Imprimir
            </button>
            <button type="button" className="boton boton--primario" onClick={() => setCodigo(null)}>
              Ya lo guardé
            </button>
          </div>
        </div>
      ) : (
        <form className="configuracion__formulario configuracion__en-linea" onSubmit={(e) => void generar(e)} noValidate>
          <CampoContrasena
            etiqueta="Tu contraseña"
            autoComplete="current-password"
            valor={contrasena}
            alCambiar={(v) => {
              setContrasena(v);
              setError(null);
            }}
            error={error ?? undefined}
          />
          <button type="submit" className="boton boton--secundario" disabled={generando}>
            {generando ? 'Generando…' : 'Generar código nuevo'}
          </button>
        </form>
      )}
    </Seccion>
  );
}
