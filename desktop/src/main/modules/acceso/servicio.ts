/**
 * Ingreso por rol, cierre de sesión, cambio de contraseñas y recuperación del propietario.
 *
 * Mensajes de error genéricos: no se distingue "rol inexistente" de "contraseña incorrecta".
 * Los permisos de cada canal los controla el procesador IPC; acá se controla lo que
 * depende de los datos (contraseña actual, código de recuperación, intentos).
 */
import type { CodigoRecuperacion, EntradaValidada, Perfil, Rol } from '../../../shared/contratos';
import { ErrorDominio } from '../../../shared/errores';
import type { Sesion } from '../../sesion';
import type { RepositorioComercio } from '../comercio/repositorio';
import { crearHash, generarCodigoRecuperacion, normalizarCodigo, verificarHash } from './claves';
import { LimiteIntentos } from './limite-intentos';

const CLAVE_RECUPERACION = 'recuperacion';

function errorDeEspera(ms: number): ErrorDominio {
  const segundos = Math.ceil(ms / 1000);
  const texto = segundos >= 60 ? `${Math.ceil(segundos / 60)} min` : `${segundos} s`;
  return new ErrorDominio('DEMASIADOS_INTENTOS', `Demasiados intentos fallidos. Esperá ${texto} y probá de nuevo.`);
}

export class ServicioAcceso {
  constructor(
    private readonly repositorio: RepositorioComercio,
    private readonly sesion: Sesion,
    private readonly limite: LimiteIntentos = new LimiteIntentos(),
    private readonly ahora: () => Date = () => new Date(),
  ) {}

  perfil(): Perfil {
    const comercio = this.repositorio.obtener();
    const configurado = this.repositorio.configurado();
    const rol = configurado ? this.sesion.rol() : null;
    return {
      configurado,
      rol,
      nombre: rol === 'OWNER' ? (comercio?.propietario ?? null) : rol === 'EMPLOYEE' ? 'Empleado' : null,
      comercio: comercio?.nombre ?? null,
    };
  }

  async iniciarSesion(entrada: EntradaValidada<'acceso:iniciarSesion'>): Promise<Perfil> {
    if (!this.repositorio.configurado()) {
      throw new ErrorDominio('NO_CONFIGURADO', 'Primero hay que configurar el comercio.');
    }
    const espera = this.limite.espera(entrada.rol);
    if (espera > 0) throw errorDeEspera(espera);

    const usuario = this.repositorio.usuario(entrada.rol);
    const valida = usuario !== undefined && (await verificarHash(entrada.contrasena, usuario.hash_contrasena));
    if (!valida) {
      this.limite.registrarFallo(entrada.rol);
      throw new ErrorDominio('CREDENCIALES_INVALIDAS', 'La contraseña no es correcta.');
    }
    this.limite.registrarAcierto(entrada.rol);
    this.sesion.iniciar(entrada.rol);
    return this.perfil();
  }

  cerrarSesion(): Perfil {
    this.sesion.cerrar();
    return this.perfil();
  }

  /**
   * Solo el propietario llega acá (lo exige el contrato del canal).
   * Para cambiar la suya debe confirmar la actual; la del empleado la fija directamente.
   */
  async cambiarContrasena(entrada: EntradaValidada<'acceso:cambiarContrasena'>): Promise<null> {
    if (entrada.rol === 'OWNER') {
      const propietario = this.repositorio.usuario('OWNER');
      const valida = propietario !== undefined && (await verificarHash(entrada.actual, propietario.hash_contrasena));
      if (!valida) throw new ErrorDominio('CREDENCIALES_INVALIDAS', 'La contraseña actual no es correcta.');
    }
    await this.exigirDistintaDelOtroRol(entrada.rol, entrada.nueva);
    this.repositorio.cambiarContrasena(entrada.rol as Rol, await crearHash(entrada.nueva), this.ahora().toISOString());
    return null;
  }

  /**
   * Si las dos contraseñas fueran iguales, el empleado podría entrar como propietario.
   */
  private async exigirDistintaDelOtroRol(rol: Rol, nueva: string): Promise<void> {
    const otro = this.repositorio.usuario(rol === 'OWNER' ? 'EMPLOYEE' : 'OWNER');
    if (otro !== undefined && (await verificarHash(nueva, otro.hash_contrasena))) {
      throw new ErrorDominio(
        'CONTRASENA_REPETIDA',
        'Las contraseñas del propietario y del empleado tienen que ser distintas.',
      );
    }
  }

  /**
   * Reemplaza el código de recuperación (por ejemplo, si se perdió el papel).
   * Pide la contraseña del propietario aunque ya haya sesión: el código da acceso total.
   */
  async nuevoCodigo(entrada: EntradaValidada<'acceso:nuevoCodigo'>): Promise<CodigoRecuperacion> {
    const espera = this.limite.espera('OWNER');
    if (espera > 0) throw errorDeEspera(espera);
    const propietario = this.repositorio.usuario('OWNER');
    const valida = propietario !== undefined && (await verificarHash(entrada.contrasena, propietario.hash_contrasena));
    if (!valida) {
      this.limite.registrarFallo('OWNER');
      throw new ErrorDominio('CREDENCIALES_INVALIDAS', 'La contraseña no es correcta.');
    }
    this.limite.registrarAcierto('OWNER');
    const codigoRecuperacion = generarCodigoRecuperacion();
    this.repositorio.cambiarCodigoRecuperacion(await crearHash(normalizarCodigo(codigoRecuperacion)), this.ahora().toISOString());
    return { codigoRecuperacion };
  }

  /**
   * Con el código impreso al configurar, el propietario fija una contraseña nueva.
   * El código usado se reemplaza por uno nuevo, que se muestra una sola vez.
   */
  async recuperar(entrada: EntradaValidada<'acceso:recuperar'>): Promise<CodigoRecuperacion> {
    if (!this.repositorio.configurado()) {
      throw new ErrorDominio('NO_CONFIGURADO', 'Primero hay que configurar el comercio.');
    }
    const espera = this.limite.espera(CLAVE_RECUPERACION);
    if (espera > 0) throw errorDeEspera(espera);

    const propietario = this.repositorio.usuario('OWNER');
    const guardado = propietario?.hash_recuperacion;
    const valido = guardado != null && (await verificarHash(normalizarCodigo(entrada.codigo), guardado));
    if (!valido) {
      this.limite.registrarFallo(CLAVE_RECUPERACION);
      throw new ErrorDominio('CODIGO_INVALIDO', 'El código de recuperación no es correcto.');
    }
    this.limite.registrarAcierto(CLAVE_RECUPERACION);
    await this.exigirDistintaDelOtroRol('OWNER', entrada.nueva);

    const codigoRecuperacion = generarCodigoRecuperacion();
    const [hashContrasena, hashRecuperacion] = await Promise.all([
      crearHash(entrada.nueva),
      crearHash(normalizarCodigo(codigoRecuperacion)),
    ]);
    this.repositorio.restablecerPropietario(hashContrasena, hashRecuperacion, this.ahora().toISOString());
    this.limite.registrarAcierto('OWNER');
    this.sesion.iniciar('OWNER');
    return { codigoRecuperacion };
  }
}
