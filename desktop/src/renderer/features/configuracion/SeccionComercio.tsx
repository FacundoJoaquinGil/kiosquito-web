import { useEffect, useState, type FormEvent } from 'react';

import type { DatosComercio, DatosComercioEntrada } from '../../../shared/contratos';
import { formatearCuit } from '../../../shared/validaciones';
import { llamar, mensajeDeError } from '../../api/llamar';
import { useSesion } from '../../app/sesion/contexto';
import { Aviso, Campo } from '../../ui/Formulario';
import { sinErrores, validarComercio, type ErroresComercio } from '../acceso/validar';
import Seccion from './Seccion';

type Formulario = Record<keyof DatosComercioEntrada, string>;

function aFormulario(datos: DatosComercio): Formulario {
  return {
    nombre: datos.nombre,
    propietario: datos.propietario,
    cuit: datos.cuit ? formatearCuit(datos.cuit) : '',
    direccion: datos.direccion ?? '',
    telefono: datos.telefono ?? '',
  };
}

export default function SeccionComercio() {
  const { recargar } = useSesion();
  const [formulario, setFormulario] = useState<Formulario | null>(null);
  const [errores, setErrores] = useState<ErroresComercio>({});
  const [aviso, setAviso] = useState<{ tipo: 'error' | 'exito'; texto: string } | null>(null);
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    let vigente = true;
    llamar(window.kiosquito.comercio.obtener()).then(
      (datos) => vigente && setFormulario(aFormulario(datos)),
      (error: unknown) => vigente && setAviso({ tipo: 'error', texto: mensajeDeError(error) }),
    );
    return () => {
      vigente = false;
    };
  }, []);

  function cambiar(campo: keyof Formulario, valor: string) {
    setFormulario((actual) => (actual ? { ...actual, [campo]: valor } : actual));
    setErrores((actuales) => ({ ...actuales, [campo]: undefined }));
    setAviso(null);
  }

  async function guardar(evento: FormEvent) {
    evento.preventDefault();
    if (!formulario) return;
    const encontrados = validarComercio(formulario);
    setErrores(encontrados);
    if (!sinErrores(encontrados)) return;
    setGuardando(true);
    try {
      const guardados = await llamar(window.kiosquito.comercio.actualizar(formulario));
      setFormulario(aFormulario(guardados));
      setAviso({ tipo: 'exito', texto: 'Datos guardados.' });
      await recargar();
    } catch (error) {
      setAviso({ tipo: 'error', texto: mensajeDeError(error) });
    } finally {
      setGuardando(false);
    }
  }

  return (
    <Seccion titulo="Datos del comercio" detalle="Se muestran en la app y, más adelante, en los comprobantes.">
      {formulario === null ? (
        aviso ? <Aviso tipo="error">{aviso.texto}</Aviso> : <p className="configuracion__cargando">Cargando…</p>
      ) : (
        <form className="configuracion__formulario" onSubmit={(e) => void guardar(e)} noValidate>
          <div className="configuracion__grilla">
            <Campo
              etiqueta="Nombre del comercio"
              obligatorio
              maxLength={100}
              valor={formulario.nombre}
              alCambiar={(v) => cambiar('nombre', v)}
              error={errores.nombre}
            />
            <Campo
              etiqueta="Nombre del propietario"
              obligatorio
              maxLength={100}
              valor={formulario.propietario}
              alCambiar={(v) => cambiar('propietario', v)}
              error={errores.propietario}
            />
            <Campo
              etiqueta="CUIT"
              inputMode="numeric"
              maxLength={13}
              valor={formulario.cuit}
              alCambiar={(v) => cambiar('cuit', v)}
              error={errores.cuit}
            />
            <Campo
              etiqueta="Teléfono"
              type="tel"
              maxLength={30}
              valor={formulario.telefono}
              alCambiar={(v) => cambiar('telefono', v)}
              error={errores.telefono}
            />
            <div className="configuracion__grilla-completa">
              <Campo
                etiqueta="Dirección"
                maxLength={150}
                valor={formulario.direccion}
                alCambiar={(v) => cambiar('direccion', v)}
                error={errores.direccion}
              />
            </div>
          </div>
          <div className="configuracion__pie">
            {aviso && <Aviso tipo={aviso.tipo}>{aviso.texto}</Aviso>}
            <button type="submit" className="boton boton--primario" disabled={guardando}>
              {guardando ? 'Guardando…' : 'Guardar cambios'}
            </button>
          </div>
        </form>
      )}
    </Seccion>
  );
}
