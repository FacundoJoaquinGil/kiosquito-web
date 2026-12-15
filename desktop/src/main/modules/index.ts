/**
 * Arma los servicios de negocio y sus manejadores IPC sobre una base abierta.
 * Lo usan el proceso principal y las pruebas, así ambos ejercitan exactamente el mismo cableado.
 */
import type { Base } from '../db/conexion';
import type { Manejadores } from '../ipc/procesador';
import type { Sesion } from '../sesion';
import { manejadoresAcceso } from './acceso/canales';
import { LimiteIntentos } from './acceso/limite-intentos';
import { ServicioAcceso } from './acceso/servicio';
import { manejadoresCaja } from './caja/canales';
import { RepositorioCaja } from './caja/repositorio';
import { ServicioCaja } from './caja/servicio';
import { manejadoresComercio } from './comercio/canales';
import { manejadoresDevoluciones } from './devoluciones/canales';
import { ServicioDevoluciones } from './devoluciones/servicio';
import { RepositorioComercio } from './comercio/repositorio';
import { ServicioComercio } from './comercio/servicio';
import { manejadoresProductos } from './productos/canales';
import { RepositorioProductos } from './productos/repositorio';
import { ServicioProductos } from './productos/servicio';
import { manejadoresReportes } from './reportes/canales';
import { RepositorioReportes } from './reportes/repositorio';
import { ServicioReportes } from './reportes/servicio';
import { manejadoresSistema } from './sistema/canales';
import { manejadoresStock } from './stock/canales';
import { ServicioStock } from './stock/servicio';
import { manejadoresVentas } from './ventas/canales';
import { RepositorioVentas } from './ventas/repositorio';
import { ServicioVentas, type PasoVenta } from './ventas/servicio';
import type { ServicioSistema } from './sistema/servicio';

export interface OpcionesModulos {
  /** Reloj inyectable para las pruebas del límite de intentos. */
  ahora?: () => number;
  /** Reloj de las operaciones de caja y ventas (pruebas de varios días). */
  fecha?: () => Date;
  /** Solo pruebas: simula un corte a mitad de la transacción de venta. */
  alTerminarPasoVenta?: (paso: PasoVenta) => void;
}

export function crearManejadores(
  base: Base,
  sistema: ServicioSistema,
  sesion: Sesion,
  opciones: OpcionesModulos = {},
): Manejadores {
  const repositorioComercio = new RepositorioComercio(base);
  const limite = new LimiteIntentos(opciones.ahora);
  const repositorioProductos = new RepositorioProductos(base);
  const caja = new ServicioCaja(new RepositorioCaja(base), opciones.fecha);
  const repositorioVentas = new RepositorioVentas(base);
  const ventas = new ServicioVentas(repositorioVentas, repositorioProductos, caja, {
    ...(opciones.fecha ? { ahora: opciones.fecha } : {}),
    ...(opciones.alTerminarPasoVenta ? { alTerminarPaso: opciones.alTerminarPasoVenta } : {}),
  });
  return {
    ...manejadoresSistema(sistema),
    ...manejadoresComercio(new ServicioComercio(repositorioComercio, sesion)),
    ...manejadoresAcceso(new ServicioAcceso(repositorioComercio, sesion, limite)),
    ...manejadoresProductos(new ServicioProductos(repositorioProductos)),
    ...manejadoresStock(new ServicioStock(repositorioProductos)),
    ...manejadoresCaja(caja),
    ...manejadoresVentas(ventas),
    ...manejadoresDevoluciones(new ServicioDevoluciones(repositorioVentas, ventas, repositorioProductos, caja, opciones.fecha)),
    ...manejadoresReportes(new ServicioReportes(new RepositorioReportes(base))),
  };
}
