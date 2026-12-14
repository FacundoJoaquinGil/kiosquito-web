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
import { RepositorioComercio } from './comercio/repositorio';
import { ServicioComercio } from './comercio/servicio';
import { manejadoresProductos } from './productos/canales';
import { RepositorioProductos } from './productos/repositorio';
import { ServicioProductos } from './productos/servicio';
import { manejadoresSistema } from './sistema/canales';
import { manejadoresStock } from './stock/canales';
import { ServicioStock } from './stock/servicio';
import type { ServicioSistema } from './sistema/servicio';

export interface OpcionesModulos {
  /** Reloj inyectable para las pruebas del límite de intentos. */
  ahora?: () => number;
  /** Reloj de las operaciones de caja (pruebas de sesiones de varios días). */
  fecha?: () => Date;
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
  return {
    ...manejadoresSistema(sistema),
    ...manejadoresComercio(new ServicioComercio(repositorioComercio, sesion)),
    ...manejadoresAcceso(new ServicioAcceso(repositorioComercio, sesion, limite)),
    ...manejadoresProductos(new ServicioProductos(repositorioProductos)),
    ...manejadoresStock(new ServicioStock(repositorioProductos)),
    ...manejadoresCaja(new ServicioCaja(new RepositorioCaja(base), opciones.fecha)),
  };
}
