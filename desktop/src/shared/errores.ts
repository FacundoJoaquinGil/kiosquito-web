/**
 * Códigos de error que pueden cruzar la frontera IPC.
 * La interfaz decide qué mensaje mostrar a partir del código; nunca recibe trazas internas.
 */
export const CODIGOS_ERROR = [
  'ENTRADA_INVALIDA',
  'CANAL_DESCONOCIDO',
  'REMITENTE_INVALIDO',
  'SIN_SESION',
  'NO_AUTORIZADO',
  'BASE_MAS_NUEVA',
  'BASE_DANADA',
  'YA_CONFIGURADO',
  'NO_CONFIGURADO',
  'CREDENCIALES_INVALIDAS',
  'DEMASIADOS_INTENTOS',
  'CODIGO_INVALIDO',
  'CONTRASENA_REPETIDA',
  'NO_ENCONTRADO',
  'CODIGO_DUPLICADO',
  'NOMBRE_DUPLICADO',
  'CATEGORIA_EN_USO',
  'CANTIDAD_INVALIDA',
  'STOCK_INSUFICIENTE',
  'UNIDAD_CON_HISTORIAL',
  'PRODUCTO_ELIMINADO',
  'NO_CORREGIBLE',
  'SIN_CAMBIOS',
  'CAJA_YA_ABIERTA',
  'CAJA_CERRADA',
  'EFECTIVO_INSUFICIENTE',
  'PRODUCTO_NO_DISPONIBLE',
  'PRECIO_CAMBIADO',
  'PAGO_INSUFICIENTE',
  'VENTA_NO_CANCELABLE',
  'DEVOLUCION_EXCEDIDA',
  'YA_ENTREGADO',
  'RESPALDO_NO_CONFIGURADO',
  'COPIA_INVALIDA',
  'ESPACIO_INSUFICIENTE',
  'RESPALDO_EN_CURSO',
  'DISCO_LLENO',
  'BASE_DEMASIADO_GRANDE',
  'SIN_ARCHIVO',
  'SIN_LICENCIA',
  'LICENCIA_VERIFICANDO',
  'LICENCIA_RECHAZADA',
  'SIN_CONEXION',
  'ACTUALIZACION_INVALIDA',
  'ACTUALIZANDO',
  'NO_DISPONIBLE',
  'ERROR_INTERNO',
] as const;

export type CodigoError = (typeof CODIGOS_ERROR)[number];

export interface ErrorSerializado {
  codigo: CodigoError;
  mensaje: string;
}

/** Resultado de toda invocación IPC: éxito con datos o error con código. */
export type Resultado<T> = { ok: true; datos: T } | { ok: false; error: ErrorSerializado };

/**
 * Error esperado del negocio. Su mensaje se muestra al usuario tal cual,
 * así que debe estar escrito para el comerciante, no para el programador.
 */
export class ErrorDominio extends Error {
  readonly codigo: CodigoError;

  constructor(codigo: CodigoError, mensaje: string) {
    super(mensaje);
    this.name = 'ErrorDominio';
    this.codigo = codigo;
  }
}
