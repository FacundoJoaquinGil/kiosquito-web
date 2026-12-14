/**
 * Recuperación del propietario con el código impreso al configurar.
 * Al terminar entrega un código nuevo (el usado deja de servir) e inicia la sesión.
 */
import { useState, type FormEvent } from 'react';

import { MINIMO_CONTRASENA } from '../../../shared/validaciones';
import { llamar, mensajeDeError } from '../../api/llamar';
import { useSesion } from '../../app/sesion/contexto';
import { Aviso, Campo, CampoContrasena } from '../../ui/Formulario';
import MarcoAcceso from './MarcoAcceso';
import TarjetaCodigo from './TarjetaCodigo';
import { sinErrores, validarNuevaContrasena, type ErroresContrasena } from './validar';

interface Props {
  comercio: string;
  alVolver: () => void;
}

export default function Recuperacion({ comercio, alVolver }: Props) {
  const { recargar } = useSesion();
  const [codigo, setCodigo] = useState('');
  const [nueva, setNueva] = useState('');
  const [repetida, setRepetida] = useState('');
  const [errores, setErrores] = useState<ErroresContrasena & { codigo?: string }>({});
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [codigoNuevo, setCodigoNuevo] = useState<string | null>(null);

  async function restablecer(evento: FormEvent) {
    evento.preventDefault();
    const encontrados: ErroresContrasena & { codigo?: string } = validarNuevaContrasena('OWNER', nueva, repetida);
    if (codigo.trim() === '') encontrados.codigo = 'Escribí el código de recuperación.';
    setErrores(encontrados);
    if (!sinErrores(encontrados)) return;

    setEnviando(true);
    setError(null);
    try {
      const respuesta = await llamar(window.kiosquito.acceso.recuperar({ codigo, nueva }));
      setCodigoNuevo(respuesta.codigoRecuperacion);
    } catch (problema) {
      setError(mensajeDeError(problema));
    } finally {
      setEnviando(false);
    }
  }

  if (codigoNuevo) {
    return (
      <MarcoAcceso comercio={comercio}>
        <TarjetaCodigo
          codigo={codigoNuevo}
          comercio={comercio}
          titulo="Listo. Este es tu nuevo código"
          alContinuar={() => void recargar()}
        />
      </MarcoAcceso>
    );
  }

  return (
    <MarcoAcceso comercio={comercio}>
      <form className="acceso__formulario" onSubmit={(e) => void restablecer(e)} noValidate>
        <header className="acceso__encabezado">
          <h1>Recuperar acceso</h1>
          <p>Escribí el código de recuperación que imprimiste al configurar Kiosquito y elegí una contraseña nueva.</p>
        </header>

        <Campo
          etiqueta="Código de recuperación"
          obligatorio
          autoFocus
          autoComplete="off"
          spellCheck={false}
          maxLength={64}
          className="campo__entrada--codigo"
          placeholder="XXXX-XXXX-XXXX-XXXX-XXXX"
          valor={codigo}
          alCambiar={(v) => {
            setCodigo(v);
            setErrores(({ codigo: _codigo, ...resto }) => resto);
          }}
          error={errores.codigo}
        />
        <CampoContrasena
          etiqueta="Contraseña nueva del propietario"
          valor={nueva}
          alCambiar={setNueva}
          error={errores.nueva}
          ayuda={`Al menos ${MINIMO_CONTRASENA.OWNER} caracteres.`}
        />
        <CampoContrasena etiqueta="Repetila" valor={repetida} alCambiar={setRepetida} error={errores.repetida} />

        {error && <Aviso tipo="error">{error}</Aviso>}

        <div className="acceso__botones">
          <button type="button" className="boton boton--secundario" onClick={alVolver} disabled={enviando}>
            Volver
          </button>
          <button type="submit" className="boton boton--primario" disabled={enviando}>
            {enviando ? 'Verificando…' : 'Restablecer contraseña'}
          </button>
        </div>
      </form>
    </MarcoAcceso>
  );
}
