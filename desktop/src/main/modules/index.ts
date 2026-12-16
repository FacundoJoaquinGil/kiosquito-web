/**
 * Arma los servicios de negocio y sus manejadores IPC sobre una base abierta.
 * Lo usan el proceso principal y las pruebas, así ambos ejercitan exactamente el mismo cableado.
 */
import path from 'path';

import type { Base } from '../db/conexion';
import { MIGRACIONES } from '../db/migraciones';
import { espacioLibre } from '../platform/disco';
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
import { ClavesPublicas } from '../platform/firmas';
import { manejadoresActualizaciones } from './actualizaciones/canales';
import { ServicioActualizaciones, type OpcionesActualizaciones } from './actualizaciones/servicio';
import { Verificador } from './licencia/documento';
import { manejadoresMedicion } from './medicion/canales';
import { ServicioMedicion, type OpcionesMedicion } from './medicion/servicio';
import { manejadoresLicencia } from './licencia/canales';
import { ServicioLicencia, type OpcionesLicencia } from './licencia/servicio';
import { manejadoresRespaldos } from './respaldos/canales';
import { ServicioRespaldos, type OpcionesRespaldos } from './respaldos/servicio';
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
  /**
   * Copias de seguridad: rutas, diálogos y reinicio. Si falta algo, las pruebas usan carpetas
   * junto a la base, sin diálogos y sin reinicio.
   */
  respaldos?: Partial<OpcionesRespaldos>;
  /** Licencia: archivo, claves, huella y transporte. Por defecto (pruebas), sin servidor ni claves. */
  licencia?: Partial<OpcionesLicencia>;
  /** Actualizaciones: servidor, claves y cómo lanzar el instalador. Por defecto, sin servidor. */
  actualizaciones?: Partial<OpcionesActualizaciones>;
  /** Medición (etapa 11): solo activa en la compilación de medición. */
  medicion?: Partial<OpcionesMedicion>;
}

export interface Modulos {
  manejadores: Manejadores;
  respaldos: ServicioRespaldos;
  licencia: ServicioLicencia;
  actualizaciones: ServicioActualizaciones;
  medicion: ServicioMedicion;
}

/** Arma los servicios y devuelve también el de copias, que el proceso principal usa en segundo plano. */
export function crearModulos(base: Base, sistema: ServicioSistema, sesion: Sesion, opciones: OpcionesModulos = {}): Modulos {
  const repositorioComercio = new RepositorioComercio(base);
  const limite = new LimiteIntentos(opciones.ahora);
  const repositorioProductos = new RepositorioProductos(base);
  const caja = new ServicioCaja(new RepositorioCaja(base), opciones.fecha);
  const repositorioVentas = new RepositorioVentas(base);
  const ventas = new ServicioVentas(repositorioVentas, repositorioProductos, caja, {
    ...(opciones.fecha ? { ahora: opciones.fecha } : {}),
    ...(opciones.alTerminarPasoVenta ? { alTerminarPaso: opciones.alTerminarPasoVenta } : {}),
  });
  const carpetaBase = path.dirname(base.name);
  const respaldos = new ServicioRespaldos(base, repositorioComercio, {
    rutas: {
      base: base.name,
      internas: path.join(carpetaBase, 'respaldos-internos'),
      copias: path.join(carpetaBase, 'copias'),
    },
    versionApp: '0.0.0',
    versionEsquema: MIGRACIONES.length,
    espacioLibre,
    elegirCarpeta: async () => null,
    elegirArchivo: async () => null,
    reiniciar: () => undefined,
    limite,
    ...(opciones.fecha ? { ahora: opciones.fecha } : {}),
    ...opciones.respaldos,
  });
  const licencia = new ServicioLicencia(repositorioComercio, {
    archivo: path.join(carpetaBase, 'licencia.json'),
    verificador: new Verificador([]),
    huella: async () => null,
    transporte: null,
    app: { version: '0.0.0', variante: 'moderno' },
    ...(opciones.fecha ? { ahora: opciones.fecha } : {}),
    ...opciones.licencia,
  });
  const actualizaciones = new ServicioActualizaciones({
    carpeta: path.join(carpetaBase, 'actualizaciones'),
    versionActual: '0.0.0',
    variante: 'moderno',
    arch: process.arch,
    url: null,
    claves: new ClavesPublicas([]),
    transporte: null,
    espacioLibre,
    antesDeInstalar: () => respaldos.copiaAntesDeActualizar(),
    ejecutarInstalador: () => undefined,
    ...(opciones.fecha ? { ahora: opciones.fecha } : {}),
    ...opciones.actualizaciones,
  });
  const medicion = new ServicioMedicion(base, {
    activa: false,
    venceEn: null,
    carpeta: path.join(carpetaBase, 'registros'),
    memoria: () => ({ totalMb: 0, principalMb: 0, ventanaMb: 0, gpuMb: 0, otrosMb: 0, libreSistemaMb: 0 }),
    abrirCarpeta: () => undefined,
    ...(opciones.fecha ? { ahora: opciones.fecha } : {}),
    ...opciones.medicion,
  });
  const manejadoresDeCaja = manejadoresCaja(caja);
  const manejadores: Manejadores = {
    ...manejadoresSistema(sistema),
    ...manejadoresComercio(new ServicioComercio(repositorioComercio, sesion)),
    ...manejadoresAcceso(new ServicioAcceso(repositorioComercio, sesion, limite)),
    ...manejadoresProductos(new ServicioProductos(repositorioProductos)),
    ...manejadoresStock(new ServicioStock(repositorioProductos)),
    ...manejadoresDeCaja,
    // Al cerrar la caja (fin del día) se hace la copia automática, sin demorar la respuesta.
    'caja:cerrar': (entrada, contexto) => {
      const sesionCerrada = manejadoresDeCaja['caja:cerrar'](entrada, contexto);
      respaldos.alCerrarCaja();
      return sesionCerrada;
    },
    ...manejadoresVentas(ventas),
    ...manejadoresDevoluciones(new ServicioDevoluciones(repositorioVentas, ventas, repositorioProductos, caja, opciones.fecha)),
    ...manejadoresReportes(new ServicioReportes(new RepositorioReportes(base))),
    ...manejadoresRespaldos(respaldos),
    ...manejadoresLicencia(licencia),
    ...manejadoresActualizaciones(actualizaciones),
    ...manejadoresMedicion(medicion, () => manejadores),
  };
  // En la compilación de medición se toma el tiempo de cada pedido.
  return { manejadores: medicion.envolver(manejadores), respaldos, licencia, actualizaciones, medicion };
}

export function crearManejadores(
  base: Base,
  sistema: ServicioSistema,
  sesion: Sesion,
  opciones: OpcionesModulos = {},
): Manejadores {
  return crearModulos(base, sistema, sesion, opciones).manejadores;
}
