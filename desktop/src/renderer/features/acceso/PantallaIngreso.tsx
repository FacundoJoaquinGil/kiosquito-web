/**
 * Ingreso por rol: se elige Empleado o Propietario y se escribe la contraseña.
 * El rol elegido por última vez se recuerda en este equipo para ahorrar un clic.
 */
import { useRef, useState, type FormEvent } from 'react';

import type { Rol } from '../../../shared/contratos';
import { llamar, mensajeDeError } from '../../api/llamar';
import { useSesion } from '../../app/sesion/contexto';
import flecha from '../../assets/iconos/flecha.svg';
import { Aviso, CampoContrasena } from '../../ui/Formulario';
import MarcoAcceso from './MarcoAcceso';
import Recuperacion from './Recuperacion';

const CLAVE_ULTIMO_ROL = 'kiosquito.ultimoRol';

const OPCIONES: { rol: Rol; nombre: string; detalle: string }[] = [
  { rol: 'EMPLOYEE', nombre: 'Empleado', detalle: 'Vender, caja y mercadería' },
  { rol: 'OWNER', nombre: 'Propietario', detalle: 'Administración completa' },
];

function leerUltimoRol(): Rol {
  try {
    return localStorage.getItem(CLAVE_ULTIMO_ROL) === 'OWNER' ? 'OWNER' : 'EMPLOYEE';
  } catch {
    return 'EMPLOYEE';
  }
}

function guardarUltimoRol(rol: Rol): void {
  try {
    localStorage.setItem(CLAVE_ULTIMO_ROL, rol);
  } catch {
    // Sin almacenamiento: solo se pierde la comodidad de recordar el rol.
  }
}

export default function PantallaIngreso() {
  const { perfil, establecer } = useSesion();
  const [rol, setRol] = useState<Rol>(leerUltimoRol);
  const [contrasena, setContrasena] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [ayudaEmpleado, setAyudaEmpleado] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [recuperando, setRecuperando] = useState(false);
  const formulario = useRef<HTMLFormElement>(null);

  function elegir(nuevo: Rol) {
    setRol(nuevo);
    setError(null);
    setAyudaEmpleado(false);
    formulario.current?.querySelector<HTMLInputElement>('input[name="contrasena"]')?.focus();
  }

  async function ingresar(evento: FormEvent) {
    evento.preventDefault();
    if (contrasena === '') {
      setError('Escribí la contraseña.');
      return;
    }
    setEnviando(true);
    setError(null);
    try {
      const nuevoPerfil = await llamar(window.kiosquito.acceso.iniciarSesion({ rol, contrasena }));
      guardarUltimoRol(rol);
      establecer(nuevoPerfil);
    } catch (problema) {
      setError(mensajeDeError(problema));
      setContrasena('');
    } finally {
      setEnviando(false);
    }
  }

  function olvide() {
    if (rol === 'OWNER') setRecuperando(true);
    else setAyudaEmpleado(true);
  }

  if (recuperando) {
    return <Recuperacion comercio={perfil.comercio ?? ''} alVolver={() => setRecuperando(false)} />;
  }

  return (
    <MarcoAcceso comercio={perfil.comercio}>
      <form ref={formulario} className="acceso__formulario" onSubmit={(e) => void ingresar(e)} noValidate>
        <header className="acceso__encabezado">
          <h1>Ingresar</h1>
          <p>¿Quién va a usar Kiosquito?</p>
        </header>

        <div className="roles" role="radiogroup" aria-label="Usuario">
          {OPCIONES.map((opcion) => (
            <button
              key={opcion.rol}
              type="button"
              role="radio"
              aria-checked={rol === opcion.rol}
              className={`roles__opcion${rol === opcion.rol ? ' roles__opcion--activa' : ''}`}
              onClick={() => elegir(opcion.rol)}
            >
              <span className="roles__nombre">{opcion.nombre}</span>
              <span className="roles__detalle">{opcion.detalle}</span>
            </button>
          ))}
        </div>

        <CampoContrasena
          etiqueta={`Contraseña del ${rol === 'OWNER' ? 'propietario' : 'empleado'}`}
          nombre="contrasena"
          autoFocus
          autoComplete="current-password"
          valor={contrasena}
          alCambiar={(valor) => {
            setContrasena(valor);
            setError(null);
          }}
        />

        {error && <Aviso tipo="error">{error}</Aviso>}
        {ayudaEmpleado && (
          <Aviso tipo="info">Pedile al propietario que te asigne una nueva desde Ajustes → Contraseñas.</Aviso>
        )}

        <button type="submit" className="boton boton--primario acceso__enviar" disabled={enviando}>
          <span>{enviando ? 'Verificando…' : 'Ingresar'}</span>
          <img className="boton__flecha" src={flecha} alt="" />
        </button>

        <button type="button" className="boton boton--enlace acceso__olvido" onClick={olvide}>
          ¿Olvidaste la contraseña?
        </button>
      </form>
    </MarcoAcceso>
  );
}
