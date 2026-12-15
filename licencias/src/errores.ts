/** Error esperado: su mensaje se muestra al comerciante (en la app) o al administrador (en el panel). */
export class ErrorLicencias extends Error {
  constructor(
    readonly codigo: string,
    mensaje: string,
    readonly estado = 400,
  ) {
    super(mensaje);
    this.name = 'ErrorLicencias';
  }
}

export const errores = {
  entrada: () => new ErrorLicencias('ENTRADA_INVALIDA', 'Los datos enviados no son válidos.'),
  claveInvalida: () =>
    new ErrorLicencias('CLAVE_INVALIDA', 'La clave de licencia no es correcta. Revisala y probá de nuevo.', 404),
  revocada: () =>
    new ErrorLicencias('LICENCIA_REVOCADA', 'Esta licencia fue dada de baja. Comunicate con Kiosquito.', 403),
  otraPc: () =>
    new ErrorLicencias(
      'LICENCIA_EN_OTRA_PC',
      'Esta licencia ya está activada en otra computadora. Cada licencia sirve para una sola PC.',
      409,
    ),
  huella: () =>
    new ErrorLicencias('HUELLA_INSUFICIENTE', 'No se pudieron leer los datos de esta computadora para activarla.', 400),
  pruebaUsada: () =>
    new ErrorLicencias(
      'PRUEBA_USADA',
      'Esta computadora ya usó la prueba gratis. Para seguir usando Kiosquito, comprá una licencia.',
      409,
    ),
  documento: () => new ErrorLicencias('DOCUMENTO_INVALIDO', 'La licencia guardada en esta PC no es válida.', 400),
  noEncontrada: () => new ErrorLicencias('NO_ENCONTRADO', 'No existe.', 404),
  yaExtendida: () => new ErrorLicencias('YA_EXTENDIDA', 'Esta prueba ya se extendió una vez.', 409),
  yaRevocada: () => new ErrorLicencias('YA_REVOCADA', 'Esta licencia ya estaba dada de baja.', 409),
  intentos: () => new ErrorLicencias('DEMASIADOS_INTENTOS', 'Demasiados intentos. Esperá unos minutos y probá de nuevo.', 429),
  noAutorizado: () => new ErrorLicencias('NO_AUTORIZADO', 'Ingresá de nuevo al panel.', 401),
  credenciales: () => new ErrorLicencias('CREDENCIALES_INVALIDAS', 'Usuario o contraseña incorrectos.', 401),
};
