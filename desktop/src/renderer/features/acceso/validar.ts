/**
 * Validación en la interfaz, para avisar al instante y campo por campo.
 * Repite las reglas de los contratos; el control definitivo lo hace el proceso principal.
 */
import type { DatosComercioEntrada, Rol } from '../../../shared/contratos';
import { MAXIMO_CONTRASENA, MINIMO_CONTRASENA, esCuitValido } from '../../../shared/validaciones';

export type ErroresComercio = Partial<Record<keyof DatosComercioEntrada, string>>;

const LARGOS: Record<keyof DatosComercioEntrada, number> = {
  nombre: 100,
  propietario: 100,
  cuit: 13,
  direccion: 150,
  telefono: 30,
};

export function validarComercio(datos: DatosComercioEntrada): ErroresComercio {
  const errores: ErroresComercio = {};
  if (datos.nombre.trim() === '') errores.nombre = 'Escribí el nombre del comercio.';
  if (datos.propietario.trim() === '') errores.propietario = 'Escribí el nombre del propietario.';
  const cuit = (datos.cuit ?? '').trim();
  if (cuit !== '' && !esCuitValido(cuit)) errores.cuit = 'Revisá el CUIT: tiene que tener 11 dígitos válidos.';
  for (const campo of Object.keys(LARGOS) as (keyof DatosComercioEntrada)[]) {
    if (!errores[campo] && (datos[campo] ?? '').trim().length > LARGOS[campo]) {
      errores[campo] = `Puede tener hasta ${LARGOS[campo]} caracteres.`;
    }
  }
  return errores;
}

export interface ErroresContrasena {
  nueva?: string;
  repetida?: string;
}

export function validarNuevaContrasena(rol: Rol, nueva: string, repetida: string): ErroresContrasena {
  const errores: ErroresContrasena = {};
  if (nueva.length < MINIMO_CONTRASENA[rol]) errores.nueva = `Tiene que tener al menos ${MINIMO_CONTRASENA[rol]} caracteres.`;
  else if (nueva.length > MAXIMO_CONTRASENA) errores.nueva = `Puede tener hasta ${MAXIMO_CONTRASENA} caracteres.`;
  else if (nueva !== repetida) errores.repetida = 'Las dos contraseñas no coinciden.';
  return errores;
}

export function sinErrores(errores: object): boolean {
  return Object.keys(errores).length === 0;
}
