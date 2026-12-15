/**
 * Asistente de primer uso: datos del comercio, contraseñas y código de recuperación.
 * Hasta que termina, ninguna otra pantalla está disponible.
 */
import { useState, type FormEvent } from 'react';

import type { DatosComercioEntrada } from '../../../shared/contratos';
import { MINIMO_CONTRASENA } from '../../../shared/validaciones';
import { llamar, mensajeDeError } from '../../api/llamar';
import { useSesion } from '../../app/sesion/contexto';
import flecha from '../../assets/iconos/flecha.svg';
import { Aviso, Campo, CampoContrasena } from '../../ui/Formulario';
import RestaurarCopia from '../respaldos/RestaurarCopia';
import MarcoAcceso from './MarcoAcceso';
import TarjetaCodigo from './TarjetaCodigo';
import { sinErrores, validarComercio, validarNuevaContrasena, type ErroresComercio, type ErroresContrasena } from './validar';

type Paso = 1 | 2 | 3;

const PASOS = ['Tu comercio', 'Contraseñas', 'Código de recuperación'] as const;

const COMERCIO_VACIO = { nombre: '', propietario: '', cuit: '', direccion: '', telefono: '' } satisfies DatosComercioEntrada;

interface Contrasenas {
  propietario: string;
  propietarioRepetida: string;
  empleado: string;
  empleadoRepetida: string;
}

interface ErroresPaso2 {
  propietario: ErroresContrasena;
  empleado: ErroresContrasena;
}

export default function AsistenteInicial() {
  const { recargar } = useSesion();
  const [paso, setPaso] = useState<Paso>(1);
  const [comercio, setComercio] = useState(COMERCIO_VACIO);
  const [erroresComercio, setErroresComercio] = useState<ErroresComercio>({});
  const [claves, setClaves] = useState<Contrasenas>({
    propietario: '',
    propietarioRepetida: '',
    empleado: '',
    empleadoRepetida: '',
  });
  const [erroresClaves, setErroresClaves] = useState<ErroresPaso2>({ propietario: {}, empleado: {} });
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [codigo, setCodigo] = useState<string | null>(null);
  const [restaurando, setRestaurando] = useState(false);

  function cambiarComercio(campo: keyof DatosComercioEntrada, valor: string) {
    setComercio((actual) => ({ ...actual, [campo]: valor }));
    setErroresComercio((actuales) => ({ ...actuales, [campo]: undefined }));
  }

  function cambiarClave(campo: keyof Contrasenas, valor: string) {
    setClaves((actual) => ({ ...actual, [campo]: valor }));
    setErroresClaves({ propietario: {}, empleado: {} });
  }

  function siguiente(evento: FormEvent) {
    evento.preventDefault();
    const errores = validarComercio(comercio);
    setErroresComercio(errores);
    if (sinErrores(errores)) setPaso(2);
  }

  async function crear(evento: FormEvent) {
    evento.preventDefault();
    const errores: ErroresPaso2 = {
      propietario: validarNuevaContrasena('OWNER', claves.propietario, claves.propietarioRepetida),
      empleado: validarNuevaContrasena('EMPLOYEE', claves.empleado, claves.empleadoRepetida),
    };
    if (sinErrores(errores.empleado) && claves.empleado === claves.propietario) {
      errores.empleado.nueva = 'Tiene que ser distinta de la del propietario.';
    }
    setErroresClaves(errores);
    if (!sinErrores(errores.propietario) || !sinErrores(errores.empleado)) return;

    setEnviando(true);
    setError(null);
    try {
      const respuesta = await llamar(
        window.kiosquito.comercio.configurar({
          comercio,
          contrasenaPropietario: claves.propietario,
          contrasenaEmpleado: claves.empleado,
        }),
      );
      setCodigo(respuesta.codigoRecuperacion);
      setPaso(3);
    } catch (problema) {
      setError(mensajeDeError(problema));
    } finally {
      setEnviando(false);
    }
  }

  if (restaurando) {
    return (
      <MarcoAcceso ancho="amplio">
        <div className="acceso__formulario">
          <header className="acceso__encabezado">
            <h1>Restaurar una copia</h1>
            <p>
              Si ya usabas Kiosquito en otra computadora, recuperá todos los datos desde una copia de seguridad (por ejemplo,
              del pendrive). Vas a necesitar la contraseña de las copias o la clave de recuperación impresa.
            </p>
          </header>
          <RestaurarCopia enAsistente />
          <button type="button" className="boton boton--enlace acceso__volver" onClick={() => setRestaurando(false)}>
            Volver y configurar un comercio nuevo
          </button>
        </div>
      </MarcoAcceso>
    );
  }

  return (
    <MarcoAcceso ancho="amplio">
      <ol className="pasos" aria-label="Pasos de la configuración">
        {PASOS.map((nombre, indice) => (
          <li
            key={nombre}
            className={`pasos__item${indice + 1 === paso ? ' pasos__item--actual' : ''}${indice + 1 < paso ? ' pasos__item--hecho' : ''}`}
            aria-current={indice + 1 === paso ? 'step' : undefined}
          >
            <span className="pasos__numero">{indice + 1}</span>
            <span className="pasos__nombre">{nombre}</span>
          </li>
        ))}
      </ol>

      {paso === 1 && (
        <form className="acceso__formulario" onSubmit={siguiente} noValidate>
          <header className="acceso__encabezado">
            <h1>Configuremos tu comercio</h1>
            <p>Estos datos aparecen en la app y, más adelante, en los comprobantes. Podés cambiarlos después en Ajustes.</p>
          </header>
          <div className="acceso__grilla">
            <Campo
              etiqueta="Nombre del comercio"
              obligatorio
              autoFocus
              maxLength={100}
              valor={comercio.nombre}
              alCambiar={(v) => cambiarComercio('nombre', v)}
              error={erroresComercio.nombre}
              placeholder="Kiosco El Sol"
            />
            <Campo
              etiqueta="Nombre del propietario"
              obligatorio
              maxLength={100}
              valor={comercio.propietario}
              alCambiar={(v) => cambiarComercio('propietario', v)}
              error={erroresComercio.propietario}
              placeholder="María López"
            />
            <Campo
              etiqueta="CUIT"
              inputMode="numeric"
              maxLength={13}
              valor={comercio.cuit}
              alCambiar={(v) => cambiarComercio('cuit', v)}
              error={erroresComercio.cuit}
              ayuda="11 dígitos, con o sin guiones."
              placeholder="20-12345678-6"
            />
            <Campo
              etiqueta="Teléfono"
              type="tel"
              maxLength={30}
              valor={comercio.telefono}
              alCambiar={(v) => cambiarComercio('telefono', v)}
              error={erroresComercio.telefono}
              placeholder="381 555-1234"
            />
            <div className="acceso__grilla-completa">
              <Campo
                etiqueta="Dirección"
                maxLength={150}
                valor={comercio.direccion}
                alCambiar={(v) => cambiarComercio('direccion', v)}
                error={erroresComercio.direccion}
                placeholder="San Martín 450, San Miguel de Tucumán"
              />
            </div>
          </div>
          <div className="acceso__botones acceso__botones--separados">
            <button type="button" className="boton boton--enlace" onClick={() => setRestaurando(true)}>
              ¿Ya usabas Kiosquito? Restaurar una copia
            </button>
            <button type="submit" className="boton boton--primario">
              <span>Siguiente</span>
              <img className="boton__flecha" src={flecha} alt="" />
            </button>
          </div>
        </form>
      )}

      {paso === 2 && (
        <form className="acceso__formulario" onSubmit={(e) => void crear(e)} noValidate>
          <header className="acceso__encabezado">
            <h1>Contraseñas</h1>
            <p>Hay dos usuarios: el propietario, que administra todo, y el empleado, que atiende el mostrador.</p>
          </header>

          <fieldset className="acceso__grupo">
            <legend>Propietario</legend>
            <p className="acceso__grupo-detalle">
              Precios, cancelaciones, estadísticas, respaldos y ajustes. Al menos {MINIMO_CONTRASENA.OWNER} caracteres.
            </p>
            <div className="acceso__grilla">
              <CampoContrasena
                etiqueta="Contraseña"
                autoFocus
                valor={claves.propietario}
                alCambiar={(v) => cambiarClave('propietario', v)}
                error={erroresClaves.propietario.nueva}
              />
              <CampoContrasena
                etiqueta="Repetila"
                valor={claves.propietarioRepetida}
                alCambiar={(v) => cambiarClave('propietarioRepetida', v)}
                error={erroresClaves.propietario.repetida}
              />
            </div>
          </fieldset>

          <fieldset className="acceso__grupo">
            <legend>Empleado</legend>
            <p className="acceso__grupo-detalle">
              Vender, caja e ingreso de mercadería. Al menos {MINIMO_CONTRASENA.EMPLOYEE} caracteres: puede ser corta
              porque se escribe seguido.
            </p>
            <div className="acceso__grilla">
              <CampoContrasena
                etiqueta="Contraseña"
                valor={claves.empleado}
                alCambiar={(v) => cambiarClave('empleado', v)}
                error={erroresClaves.empleado.nueva}
              />
              <CampoContrasena
                etiqueta="Repetila"
                valor={claves.empleadoRepetida}
                alCambiar={(v) => cambiarClave('empleadoRepetida', v)}
                error={erroresClaves.empleado.repetida}
              />
            </div>
          </fieldset>

          {error && <Aviso tipo="error">{error}</Aviso>}

          <div className="acceso__botones">
            <button type="button" className="boton boton--secundario" onClick={() => setPaso(1)} disabled={enviando}>
              Volver
            </button>
            <button type="submit" className="boton boton--primario" disabled={enviando}>
              <span>{enviando ? 'Creando…' : 'Crear comercio'}</span>
              <img className="boton__flecha" src={flecha} alt="" />
            </button>
          </div>
        </form>
      )}

      {paso === 3 && codigo && (
        <TarjetaCodigo
          codigo={codigo}
          comercio={comercio.nombre.trim()}
          titulo="Guardá tu código de recuperación"
          alContinuar={() => void recargar()}
        />
      )}
    </MarcoAcceso>
  );
}
