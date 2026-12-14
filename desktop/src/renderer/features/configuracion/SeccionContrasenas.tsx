import { useState, type FormEvent } from 'react';

import type { Rol } from '../../../shared/contratos';
import { MINIMO_CONTRASENA } from '../../../shared/validaciones';
import { llamar, mensajeDeError } from '../../api/llamar';
import { Aviso, CampoContrasena } from '../../ui/Formulario';
import { sinErrores, validarNuevaContrasena, type ErroresContrasena } from '../acceso/validar';
import Seccion from './Seccion';

export default function SeccionContrasenas() {
  return (
    <Seccion titulo="Contraseñas" detalle="El empleado no puede cambiar contraseñas; solo el propietario, desde acá.">
      <div className="configuracion__columnas">
        <CambioContrasena rol="OWNER" />
        <CambioContrasena rol="EMPLOYEE" />
      </div>
    </Seccion>
  );
}

function CambioContrasena({ rol }: { rol: Rol }) {
  const propietario = rol === 'OWNER';
  const [actual, setActual] = useState('');
  const [nueva, setNueva] = useState('');
  const [repetida, setRepetida] = useState('');
  const [errores, setErrores] = useState<ErroresContrasena & { actual?: string }>({});
  const [aviso, setAviso] = useState<{ tipo: 'error' | 'exito'; texto: string } | null>(null);
  const [guardando, setGuardando] = useState(false);

  function limpiar() {
    setErrores({});
    setAviso(null);
  }

  async function guardar(evento: FormEvent) {
    evento.preventDefault();
    const encontrados: ErroresContrasena & { actual?: string } = validarNuevaContrasena(rol, nueva, repetida);
    if (propietario && actual === '') encontrados.actual = 'Escribí tu contraseña actual.';
    setErrores(encontrados);
    if (!sinErrores(encontrados)) return;
    setGuardando(true);
    try {
      await llamar(
        window.kiosquito.acceso.cambiarContrasena(propietario ? { rol: 'OWNER', actual, nueva } : { rol: 'EMPLOYEE', nueva }),
      );
      setActual('');
      setNueva('');
      setRepetida('');
      setAviso({ tipo: 'exito', texto: 'Contraseña actualizada.' });
    } catch (error) {
      setAviso({ tipo: 'error', texto: mensajeDeError(error) });
    } finally {
      setGuardando(false);
    }
  }

  return (
    <form className="configuracion__formulario configuracion__tarjeta" onSubmit={(e) => void guardar(e)} noValidate>
      <h3>{propietario ? 'Propietario' : 'Empleado'}</h3>
      {propietario && (
        <CampoContrasena
          etiqueta="Contraseña actual"
          autoComplete="current-password"
          valor={actual}
          alCambiar={(v) => {
            setActual(v);
            limpiar();
          }}
          error={errores.actual}
        />
      )}
      <CampoContrasena
        etiqueta="Contraseña nueva"
        valor={nueva}
        alCambiar={(v) => {
          setNueva(v);
          limpiar();
        }}
        error={errores.nueva}
        ayuda={`Al menos ${MINIMO_CONTRASENA[rol]} caracteres.`}
      />
      <CampoContrasena
        etiqueta="Repetila"
        valor={repetida}
        alCambiar={(v) => {
          setRepetida(v);
          limpiar();
        }}
        error={errores.repetida}
      />
      {aviso && <Aviso tipo={aviso.tipo}>{aviso.texto}</Aviso>}
      <button type="submit" className="boton boton--secundario" disabled={guardando}>
        {guardando ? 'Guardando…' : propietario ? 'Cambiar mi contraseña' : 'Cambiar contraseña del empleado'}
      </button>
    </form>
  );
}
