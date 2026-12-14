import type { CodigoError, Resultado } from '../../shared/errores';

/** Error devuelto por el proceso principal. Su mensaje ya está escrito para el comerciante. */
export class ErrorApi extends Error {
  constructor(
    readonly codigo: CodigoError,
    mensaje: string,
  ) {
    super(mensaje);
    this.name = 'ErrorApi';
  }
}

/** Desenvuelve un Resultado: devuelve los datos o lanza ErrorApi. */
export async function llamar<T>(pedido: Promise<Resultado<T>>): Promise<T> {
  const resultado = await pedido;
  if (!resultado.ok) throw new ErrorApi(resultado.error.codigo, resultado.error.mensaje);
  return resultado.datos;
}

/** Mensaje para mostrar a partir de cualquier error capturado. */
export function mensajeDeError(error: unknown): string {
  return error instanceof ErrorApi ? error.message : 'Ocurrió un error inesperado. Probá de nuevo.';
}
