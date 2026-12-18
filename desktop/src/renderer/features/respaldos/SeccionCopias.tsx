/**
 * Ajustes › Copias de seguridad (solo el propietario).
 * Configurar la contraseña de las copias, elegir dónde se guardan, hacer una copia, ver el
 * historial y cambiar la contraseña o la clave de recuperación.
 */
import { useCallback, useEffect, useState, type FormEvent } from 'react';

import { MINIMO_CONTRASENA_COPIAS } from '../../../shared/contratos';
import type { EstadoRespaldos, RespaldoRegistrado } from '../../../shared/modelos';
import { llamar, mensajeDeError } from '../../api/llamar';
import { useSesion } from '../../app/sesion/contexto';
import { fechaHoraCorta } from '../../ui/texto';
import { Aviso, CampoContrasena, CasillaVerificacion } from '../../ui/Formulario';
import Seccion from '../configuracion/Seccion';
import { NOMBRES_ESTADO, NOMBRES_TIPO, haceCuanto, tamanoLegible } from './formato';
import TarjetaClaveCopias from './TarjetaClaveCopias';
import './respaldos.css';

function validarNueva(nueva: string, repetida: string): { nueva?: string; repetida?: string } {
  if (nueva.length < MINIMO_CONTRASENA_COPIAS) return { nueva: `Tiene que tener al menos ${MINIMO_CONTRASENA_COPIAS} caracteres.` };
  if (nueva !== repetida) return { repetida: 'No coincide con la anterior.' };
  return {};
}

export default function SeccionCopias() {
  const { perfil } = useSesion();
  const [estado, setEstado] = useState<EstadoRespaldos | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [clave, setClave] = useState<string | null>(null);

  const recargar = useCallback(async () => {
    try {
      setEstado(await llamar(window.kiosquito.respaldos.estado()));
    } catch (problema) {
      setError(mensajeDeError(problema));
    }
  }, []);

  // Mientras haya copias esperando o una en curso, la pantalla se pone al día sola: una pendiente
  // puede pasar al pendrive en segundo plano apenas se conecta.
  const esperando = estado !== null && (estado.pendientes > 0 || estado.enCurso);
  useEffect(() => {
    if (!esperando) return undefined;
    const temporizador = setInterval(() => void recargar(), 10_000);
    return () => clearInterval(temporizador);
  }, [esperando, recargar]);

  useEffect(() => {
    let vigente = true;
    window.kiosquito.respaldos.estado().then(
      (resultado) => {
        if (!vigente) return;
        if (resultado.ok) setEstado(resultado.datos);
        else setError(resultado.error.mensaje);
      },
      () => undefined,
    );
    return () => {
      vigente = false;
    };
  }, []);

  return (
    <Seccion
      titulo="Copias de seguridad"
      detalle="Copias cifradas de todos los datos. Guardalas en un pendrive o disco externo para no perder nada si se rompe o se roban la computadora."
    >
      {error && <Aviso tipo="error">{error}</Aviso>}
      {estado === null ? null : clave ? (
        <TarjetaClaveCopias
          clave={clave}
          comercio={perfil.comercio}
          alContinuar={() => {
            setClave(null);
            void recargar();
          }}
        />
      ) : !estado.configurado ? (
        <ConfigurarCopias alConfigurar={setClave} />
      ) : (
        <EstadoCopias estado={estado} alCambiar={setEstado} recargar={recargar} alClaveNueva={setClave} />
      )}
    </Seccion>
  );
}

function ConfigurarCopias({ alConfigurar }: { alConfigurar: (clave: string) => void }) {
  const [nueva, setNueva] = useState('');
  const [repetida, setRepetida] = useState('');
  const [errores, setErrores] = useState<{ nueva?: string; repetida?: string }>({});
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  async function enviar(evento: FormEvent) {
    evento.preventDefault();
    const encontrados = validarNueva(nueva, repetida);
    setErrores(encontrados);
    if (encontrados.nueva || encontrados.repetida) return;
    setEnviando(true);
    setError(null);
    try {
      const { claveRecuperacion } = await llamar(window.kiosquito.respaldos.configurar({ contrasena: nueva }));
      alConfigurar(claveRecuperacion);
    } catch (problema) {
      setError(mensajeDeError(problema));
    } finally {
      setEnviando(false);
    }
  }

  return (
    <form className="configuracion__formulario" onSubmit={(e) => void enviar(e)} noValidate>
      <Aviso tipo="info">
        Todavía no hay copias. Elegí una contraseña para las copias: sin ella (o sin la clave de recuperación que vas a
        imprimir) nadie puede abrirlas, aunque tenga el pendrive.
      </Aviso>
      <div className="configuracion__columnas">
        <CampoContrasena
          etiqueta="Contraseña de las copias"
          valor={nueva}
          alCambiar={(v) => {
            setNueva(v);
            setErrores({});
          }}
          error={errores.nueva}
          ayuda={`Al menos ${MINIMO_CONTRASENA_COPIAS} caracteres. Conviene que no sea la misma de ingreso.`}
        />
        <CampoContrasena
          etiqueta="Repetí la contraseña"
          valor={repetida}
          alCambiar={(v) => {
            setRepetida(v);
            setErrores({});
          }}
          error={errores.repetida}
        />
      </div>
      <div className="configuracion__pie">
        {error && <Aviso tipo="error">{error}</Aviso>}
        <button type="submit" className="boton boton--primario" disabled={enviando}>
          {enviando ? 'Preparando…' : 'Activar copias de seguridad'}
        </button>
      </div>
    </form>
  );
}

interface PropsEstado {
  estado: EstadoRespaldos;
  alCambiar: (estado: EstadoRespaldos) => void;
  recargar: () => Promise<void>;
  alClaveNueva: (clave: string) => void;
}

function EstadoCopias({ estado, alCambiar, recargar, alClaveNueva }: PropsEstado) {
  const [ocupado, setOcupado] = useState<'copia' | 'carpeta' | null>(null);
  const [mensaje, setMensaje] = useState<{ tipo: 'exito' | 'error'; texto: string } | null>(null);

  async function hacerCopia() {
    setOcupado('copia');
    setMensaje(null);
    try {
      const copia = await llamar(window.kiosquito.respaldos.crear());
      setMensaje({
        tipo: 'exito',
        texto:
          copia.estado === 'PENDIENTE'
            ? 'Copia hecha. La carpeta elegida no está conectada: quedó en esta PC y se pasa sola cuando la conectes.'
            : `Copia hecha y comprobada: ${copia.archivo}.`,
      });
    } catch (problema) {
      setMensaje({ tipo: 'error', texto: mensajeDeError(problema) });
    } finally {
      setOcupado(null);
      await recargar();
    }
  }

  async function elegirCarpeta() {
    setOcupado('carpeta');
    setMensaje(null);
    try {
      const nuevo = await llamar(window.kiosquito.respaldos.elegirCarpeta());
      if (nuevo) alCambiar(nuevo);
    } catch (problema) {
      setMensaje({ tipo: 'error', texto: mensajeDeError(problema) });
    } finally {
      setOcupado(null);
    }
  }

  async function ajustar(cambio: { automatico?: boolean; quitarCarpeta?: true }) {
    try {
      alCambiar(await llamar(window.kiosquito.respaldos.ajustar(cambio)));
    } catch (problema) {
      setMensaje({ tipo: 'error', texto: mensajeDeError(problema) });
    }
  }

  const ultima = estado.ultimaCorrecta;
  return (
    <div className="configuracion__formulario">
      {estado.restauracion && (
        <Aviso tipo="info">
          Datos restaurados el {fechaHoraCorta(estado.restauracion.fecha)} desde la copia del{' '}
          {fechaHoraCorta(estado.restauracion.copiaCreada)}.
        </Aviso>
      )}

      <div className="configuracion__columnas">
        <div className="configuracion__tarjeta copias__tarjeta">
          <h3>Dónde se guardan</h3>
          {estado.carpeta ? (
            <>
              <p className="copias__ruta" data-prueba="copias-carpeta">
                {estado.carpeta}
              </p>
              <p className={`copias__estado copias__estado--${estado.carpetaDisponible ? 'ok' : 'alerta'}`}>
                {estado.carpetaDisponible ? 'Conectada' : 'No está conectada: las copias quedan en esta PC hasta que la conectes'}
              </p>
            </>
          ) : (
            <>
              <p className="copias__ruta">En esta computadora</p>
              <p className="copias__estado copias__estado--alerta">
                No te protege si se rompe el disco o te roban la PC. Elegí un pendrive o disco externo.
              </p>
            </>
          )}
          <div className="copias__botones">
            <button type="button" className="boton boton--secundario" onClick={() => void elegirCarpeta()} disabled={ocupado !== null}>
              {ocupado === 'carpeta' ? 'Eligiendo…' : estado.carpeta ? 'Cambiar carpeta…' : 'Elegir pendrive o carpeta…'}
            </button>
            {estado.carpeta && (
              <button type="button" className="boton boton--enlace" onClick={() => void ajustar({ quitarCarpeta: true })}>
                Guardar en esta PC
              </button>
            )}
          </div>
        </div>

        <div className="configuracion__tarjeta copias__tarjeta">
          <h3>Última copia</h3>
          <p className="copias__ruta" data-prueba="copias-ultima">
            {ultima ? `${fechaHoraCorta(ultima)} (${haceCuanto(ultima)})` : 'Todavía no hay ninguna'}
          </p>
          {estado.pendientes > 0 && (
            <p className="copias__estado copias__estado--alerta">
              {estado.pendientes === 1 ? '1 copia espera' : `${estado.pendientes} copias esperan`} que conectes la carpeta elegida.
            </p>
          )}
          <button
            type="button"
            className="boton boton--primario"
            onClick={() => void hacerCopia()}
            disabled={ocupado !== null || estado.enCurso}
          >
            {ocupado === 'copia' || estado.enCurso ? 'Copiando y comprobando…' : 'Hacer una copia ahora'}
          </button>
        </div>
      </div>

      {mensaje && <Aviso tipo={mensaje.tipo}>{mensaje.texto}</Aviso>}

      <CasillaVerificacion
        etiqueta="Copia automática"
        detalle="Una por día y al cerrar la caja. Se conservan las últimas 7; las copias manuales no se borran nunca."
        marcada={estado.automatico}
        alCambiar={(automatico) => void ajustar({ automatico })}
      />

      <HistorialCopias copias={estado.ultimas} />
      <CredencialesCopias alClaveNueva={alClaveNueva} />
    </div>
  );
}

function HistorialCopias({ copias }: { copias: RespaldoRegistrado[] }) {
  if (copias.length === 0) return null;
  return (
    <div className="copias__historial">
      <h3>Últimas copias</h3>
      <table className="copias__tabla">
        <thead>
          <tr>
            <th>Fecha</th>
            <th>Tipo</th>
            <th>Estado</th>
            <th>Tamaño</th>
            <th>Archivo o detalle</th>
          </tr>
        </thead>
        <tbody>
          {copias.map((copia) => (
            <tr key={copia.id}>
              <td>{fechaHoraCorta(copia.iniciadoEn)}</td>
              <td>{NOMBRES_TIPO[copia.tipo]}</td>
              <td>
                <span className={`copias__insignia copias__insignia--${copia.estado.toLowerCase()}`}>{NOMBRES_ESTADO[copia.estado]}</span>
              </td>
              <td>{tamanoLegible(copia.tamanoBytes)}</td>
              <td className="copias__detalle" title={copia.carpeta ?? undefined}>
                {copia.estado === 'ERROR' ? copia.error : copia.archivo}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function CredencialesCopias({ alClaveNueva }: { alClaveNueva: (clave: string) => void }) {
  const [actual, setActual] = useState('');
  const [nueva, setNueva] = useState('');
  const [repetida, setRepetida] = useState('');
  const [errores, setErrores] = useState<{ actual?: string; nueva?: string; repetida?: string }>({});
  const [resultado, setResultado] = useState<{ tipo: 'exito' | 'error'; texto: string } | null>(null);
  const [paraClave, setParaClave] = useState('');
  const [errorClave, setErrorClave] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  async function cambiar(evento: FormEvent) {
    evento.preventDefault();
    const encontrados = { ...(actual === '' ? { actual: 'Escribí la contraseña actual o la clave de recuperación.' } : {}), ...validarNueva(nueva, repetida) };
    setErrores(encontrados);
    if (Object.keys(encontrados).length > 0) return;
    setEnviando(true);
    setResultado(null);
    try {
      await llamar(window.kiosquito.respaldos.cambiarContrasena({ credencial: actual, nueva }));
      setActual('');
      setNueva('');
      setRepetida('');
      setResultado({ tipo: 'exito', texto: 'Contraseña cambiada. Las copias ya hechas se siguen abriendo con la contraseña anterior.' });
    } catch (problema) {
      setResultado({ tipo: 'error', texto: mensajeDeError(problema) });
    } finally {
      setEnviando(false);
    }
  }

  async function renovarClave(evento: FormEvent) {
    evento.preventDefault();
    if (paraClave === '') {
      setErrorClave('Escribí la contraseña de las copias.');
      return;
    }
    setEnviando(true);
    try {
      const { claveRecuperacion } = await llamar(window.kiosquito.respaldos.nuevaClave({ contrasena: paraClave }));
      setParaClave('');
      alClaveNueva(claveRecuperacion);
    } catch (problema) {
      setErrorClave(mensajeDeError(problema));
    } finally {
      setEnviando(false);
    }
  }

  return (
    <details className="copias__credenciales">
      <summary>Contraseña y clave de recuperación de las copias</summary>
      <div className="configuracion__columnas">
        <form className="configuracion__tarjeta configuracion__formulario" onSubmit={(e) => void cambiar(e)} noValidate>
          <h3>Cambiar la contraseña de las copias</h3>
          <CampoContrasena
            etiqueta="Contraseña actual o clave de recuperación"
            autoComplete="current-password"
            valor={actual}
            alCambiar={(v) => {
              setActual(v);
              setErrores({});
            }}
            error={errores.actual}
          />
          <CampoContrasena etiqueta="Contraseña nueva" valor={nueva} alCambiar={(v) => (setNueva(v), setErrores({}))} error={errores.nueva} />
          <CampoContrasena etiqueta="Repetí la nueva" valor={repetida} alCambiar={(v) => (setRepetida(v), setErrores({}))} error={errores.repetida} />
          {resultado && <Aviso tipo={resultado.tipo}>{resultado.texto}</Aviso>}
          <button type="submit" className="boton boton--secundario" disabled={enviando}>
            Cambiar contraseña
          </button>
        </form>
        <form className="configuracion__tarjeta configuracion__formulario" onSubmit={(e) => void renovarClave(e)} noValidate>
          <h3>Nueva clave de recuperación</h3>
          <p className="copias__texto">
            Si perdiste el papel. Las copias nuevas usan la clave nueva; las anteriores se siguen abriendo con la clave vieja o
            con la contraseña.
          </p>
          <CampoContrasena
            etiqueta="Contraseña de las copias"
            autoComplete="current-password"
            valor={paraClave}
            alCambiar={(v) => {
              setParaClave(v);
              setErrorClave(null);
            }}
            error={errorClave ?? undefined}
          />
          <button type="submit" className="boton boton--secundario" disabled={enviando}>
            Generar clave nueva
          </button>
        </form>
      </div>
    </details>
  );
}
