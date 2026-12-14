/**
 * Configuración inicial y datos del comercio.
 * La configuración inicial solo puede hacerse una vez; después, los datos los edita
 * el propietario (el procesador IPC ya lo exige y el servicio no lo vuelve a suponer).
 */
import type { CodigoRecuperacion, DatosComercio, EntradaValidada } from '../../../shared/contratos';
import { ErrorDominio } from '../../../shared/errores';
import { soloDigitos } from '../../../shared/validaciones';
import type { Sesion } from '../../sesion';
import { crearHash, generarCodigoRecuperacion, normalizarCodigo } from '../acceso/claves';
import type { RepositorioComercio } from './repositorio';

function normalizarComercio(datos: DatosComercio): DatosComercio {
  return { ...datos, cuit: datos.cuit === null ? null : soloDigitos(datos.cuit) };
}

export class ServicioComercio {
  constructor(
    private readonly repositorio: RepositorioComercio,
    private readonly sesion: Sesion,
    private readonly ahora: () => Date = () => new Date(),
  ) {}

  estado(): { configurado: boolean } {
    return { configurado: this.repositorio.configurado() };
  }

  async configurar(entrada: EntradaValidada<'comercio:configurar'>): Promise<CodigoRecuperacion> {
    if (this.repositorio.configurado()) {
      throw new ErrorDominio('YA_CONFIGURADO', 'Este equipo ya está configurado.');
    }
    const codigoRecuperacion = generarCodigoRecuperacion();
    const [hashPropietario, hashEmpleado, hashRecuperacion] = await Promise.all([
      crearHash(entrada.contrasenaPropietario),
      crearHash(entrada.contrasenaEmpleado),
      crearHash(normalizarCodigo(codigoRecuperacion)),
    ]);
    // Se vuelve a comprobar dentro de la transacción: si llegaron dos pedidos a la vez, gana uno solo.
    const creado = this.repositorio.crear({
      comercio: normalizarComercio(entrada.comercio),
      hashPropietario,
      hashEmpleado,
      hashRecuperacion,
      ahora: this.ahora().toISOString(),
    });
    if (!creado) throw new ErrorDominio('YA_CONFIGURADO', 'Este equipo ya está configurado.');
    this.sesion.iniciar('OWNER');
    return { codigoRecuperacion };
  }

  obtener(): DatosComercio {
    const datos = this.repositorio.obtener();
    if (!datos) throw new ErrorDominio('NO_CONFIGURADO', 'Primero hay que configurar el comercio.');
    return datos;
  }

  actualizar(entrada: EntradaValidada<'comercio:actualizar'>): DatosComercio {
    this.obtener();
    const datos = normalizarComercio(entrada);
    this.repositorio.actualizar(datos, this.ahora().toISOString());
    return datos;
  }
}
