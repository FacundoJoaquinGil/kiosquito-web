/**
 * Actualizaciones (plan, sección 10.10). Nunca se instala nada sin que el propietario lo decida:
 *   1. Buscar (automático cuando hay Internet, o con el botón): se baja el manifiesto firmado de
 *      esta variante y arquitectura y se comprueba la firma. Si hay una versión más nueva, se avisa.
 *   2. Descargar (propietario): se controla el espacio, se baja a un .part y se comprueban tamaño
 *      y SHA-512 contra el manifiesto firmado antes de darla por buena.
 *   3. Instalar (propietario): se vuelve a comprobar el archivo, se hace una copia de los datos y
 *      se lanza el instalador en modo silencioso; Kiosquito se cierra y el instalador lo vuelve a
 *      abrir. El inicio siguiente confirma si la versión cambió (guardado.ts).
 */
import fs from 'fs';
import path from 'path';

import { PERMITIDOS_SIN_ESPACIO } from '../../../shared/contratos';
import type { Canal } from '../../../shared/canales';
import { ErrorDominio } from '../../../shared/errores';
import type { EstadoActualizaciones, FaseActualizacion } from '../../../shared/modelos';
import type { ClavesPublicas } from '../../platform/firmas';
import { escribirGuardado, leerGuardado, sha512DeArchivo, type GuardadoActualizaciones } from './guardado';
import { compararVersiones, esquemaManifiesto, type Manifiesto } from './manifiesto';

const MIB = 1024 * 1024;

export interface RespuestaJson {
  estado: number;
  datos: unknown;
}

export interface TransporteDescargas {
  obtener: (url: string) => Promise<RespuestaJson>;
  /** Descarga a `destino` y avisa los bytes recibidos. */
  descargar: (url: string, destino: string, alProgreso: (bytes: number) => void) => Promise<void>;
}

export interface OpcionesActualizaciones {
  carpeta: string;
  versionActual: string;
  variante: 'moderno' | 'clasico';
  arch: string;
  /** Carpeta pública de actualizaciones, o null si la compilación no tiene. */
  url: string | null;
  claves: ClavesPublicas;
  transporte: TransporteDescargas | null;
  espacioLibre: (ruta: string) => Promise<number | null>;
  /** Copia de los datos antes de instalar. Si falla, no se instala. */
  antesDeInstalar: () => Promise<void>;
  /** Lanza el instalador y cierra Kiosquito. */
  ejecutarInstalador: (ruta: string, argumentos: string[]) => void;
  ahora?: () => Date;
  registrar?: (mensaje: string, datos?: unknown) => void;
}

/** Instalación silenciosa del NSIS de electron-builder; --force-run vuelve a abrir Kiosquito al terminar. */
export const ARGUMENTOS_INSTALADOR = ['/S', '--updated', '--force-run'];

export class ServicioActualizaciones {
  private manifiesto: Manifiesto | null = null;
  private fase: FaseActualizacion;
  private progreso: number | null = null;
  private ultimaBusqueda: string | null = null;
  private error: string | null = null;
  private guardado: GuardadoActualizaciones;
  private readonly ahora: () => Date;

  constructor(private readonly opciones: OpcionesActualizaciones) {
    this.ahora = opciones.ahora ?? (() => new Date());
    this.guardado = leerGuardado(opciones.carpeta);
    this.fase = !this.configurado ? 'SIN_SERVIDOR' : 'SIN_BUSCAR';
    const descargada = this.guardado.descargada;
    if (descargada && compararVersiones(descargada.version, opciones.versionActual) > 0 && fs.existsSync(this.rutaDe(descargada.archivo))) {
      this.fase = 'DESCARGADA';
    }
  }

  private get configurado(): boolean {
    return this.opciones.url !== null && this.opciones.transporte !== null && this.opciones.claves.hayClaves;
  }

  private rutaDe(archivo: string): string {
    return path.join(this.opciones.carpeta, archivo);
  }

  private guardar(cambios: Partial<GuardadoActualizaciones>): void {
    this.guardado = { ...this.guardado, ...cambios };
    escribirGuardado(this.opciones.carpeta, this.guardado);
  }

  estado(): EstadoActualizaciones {
    const descargada = this.fase === 'DESCARGADA' ? this.guardado.descargada : null;
    const fuente = this.manifiesto ?? descargada;
    const disponible =
      fuente && ['DISPONIBLE', 'DESCARGANDO', 'DESCARGADA', 'INSTALANDO'].includes(this.fase)
        ? { version: fuente.version, notas: fuente.notas, tamanoBytes: 'tamano' in fuente ? fuente.tamano : 0, publicada: fuente.publicada }
        : null;
    return {
      versionActual: this.opciones.versionActual,
      fase: this.fase,
      disponible,
      progreso: this.progreso,
      ultimaBusqueda: this.ultimaBusqueda,
      error: this.error,
      ultimoResultado: this.guardado.ultimoResultado,
    };
  }

  /* ---------------------------------------------------------------- */
  /* Buscar                                                            */
  /* ---------------------------------------------------------------- */

  async buscar(silenciosa = false): Promise<EstadoActualizaciones> {
    if (!this.configurado) return this.estado();
    if (this.fase === 'DESCARGANDO' || this.fase === 'INSTALANDO') return this.estado();
    const url = `${this.opciones.url!.replace(/\/$/, '')}/${this.opciones.variante}-${this.opciones.arch}.json`;
    try {
      const respuesta = await this.opciones.transporte!.obtener(url);
      this.ultimaBusqueda = this.ahora().toISOString();
      if (respuesta.estado === 404) {
        this.error = null;
        this.manifiesto = null;
        if (this.fase !== 'DESCARGADA') this.fase = 'AL_DIA';
        return this.estado();
      }
      const firmado = (respuesta.datos as { manifiesto?: unknown } | null)?.manifiesto;
      const validacion = esquemaManifiesto.safeParse(this.opciones.claves.leer(typeof firmado === 'string' ? firmado : null));
      if (respuesta.estado !== 200 || !validacion.success) {
        throw new ErrorDominio('ACTUALIZACION_INVALIDA', 'La actualización publicada no tiene una firma válida de Kiosquito. No se descargó nada.');
      }
      const manifiesto = validacion.data;
      if (manifiesto.variante !== this.opciones.variante || manifiesto.arch !== this.opciones.arch) {
        throw new ErrorDominio('ACTUALIZACION_INVALIDA', 'La actualización publicada es para otro tipo de instalador. No se descargó nada.');
      }
      this.error = null;
      if (compararVersiones(manifiesto.version, this.opciones.versionActual) <= 0) {
        this.manifiesto = null;
        this.fase = 'AL_DIA';
      } else {
        this.manifiesto = manifiesto;
        const yaDescargada = this.guardado.descargada;
        this.fase =
          yaDescargada?.version === manifiesto.version && yaDescargada.sha512 === manifiesto.sha512 && fs.existsSync(this.rutaDe(yaDescargada.archivo))
            ? 'DESCARGADA'
            : 'DISPONIBLE';
      }
    } catch (error) {
      const mensaje =
        error instanceof ErrorDominio ? error.message : 'No se pudo consultar si hay actualizaciones. Revisá la conexión a Internet.';
      this.error = mensaje;
      this.opciones.registrar?.('Búsqueda de actualizaciones sin éxito', error instanceof Error ? error.message : error);
      if (!silenciosa) throw error instanceof ErrorDominio ? error : new ErrorDominio('SIN_CONEXION', mensaje);
    }
    return this.estado();
  }

  /* ---------------------------------------------------------------- */
  /* Descargar                                                         */
  /* ---------------------------------------------------------------- */

  /** Empieza la descarga y responde enseguida; la interfaz consulta el progreso con estado(). */
  async descargar(): Promise<EstadoActualizaciones> {
    const manifiesto = this.manifiesto;
    if (this.fase === 'DESCARGANDO') return this.estado();
    if (!manifiesto || this.fase !== 'DISPONIBLE') {
      throw new ErrorDominio('ACTUALIZACION_INVALIDA', 'No hay una actualización para descargar. Buscá de nuevo.');
    }
    fs.mkdirSync(this.opciones.carpeta, { recursive: true });
    const necesario = manifiesto.tamano * 2 + 50 * MIB;
    const libre = await this.opciones.espacioLibre(this.opciones.carpeta);
    if (libre !== null && libre < necesario) {
      throw new ErrorDominio('ESPACIO_INSUFICIENTE', `No hay espacio para descargar la actualización (hacen falta ${Math.ceil(necesario / MIB)} MB).`);
    }
    this.fase = 'DESCARGANDO';
    this.progreso = 0;
    this.error = null;
    void this.descargarEnFondo(manifiesto);
    return this.estado();
  }

  private async descargarEnFondo(manifiesto: Manifiesto): Promise<void> {
    const destino = this.rutaDe(manifiesto.archivo);
    const parcial = `${destino}.part`;
    try {
      fs.rmSync(parcial, { force: true });
      const url = `${this.opciones.url!.replace(/\/$/, '')}/${encodeURIComponent(manifiesto.archivo)}`;
      await this.opciones.transporte!.descargar(url, parcial, (bytes) => {
        this.progreso = Math.min(1, bytes / manifiesto.tamano);
      });
      const { size } = fs.statSync(parcial);
      if (size !== manifiesto.tamano || (await sha512DeArchivo(parcial)) !== manifiesto.sha512) {
        throw new ErrorDominio('ACTUALIZACION_INVALIDA', 'El archivo descargado no coincide con la actualización publicada. Se descartó.');
      }
      fs.renameSync(parcial, destino);
      this.guardar({
        descargada: {
          version: manifiesto.version,
          archivo: manifiesto.archivo,
          sha512: manifiesto.sha512,
          tamano: manifiesto.tamano,
          notas: manifiesto.notas,
          publicada: manifiesto.publicada,
        },
      });
      this.fase = 'DESCARGADA';
    } catch (error) {
      fs.rmSync(parcial, { force: true });
      this.fase = 'DISPONIBLE';
      this.error =
        error instanceof ErrorDominio ? error.message : 'Se cortó la descarga. Revisá la conexión a Internet y probá de nuevo.';
      this.opciones.registrar?.('Descarga de actualización sin éxito', error instanceof Error ? error.message : error);
    } finally {
      this.progreso = null;
    }
  }

  /* ---------------------------------------------------------------- */
  /* Instalar                                                          */
  /* ---------------------------------------------------------------- */

  async instalar(): Promise<EstadoActualizaciones> {
    const descargada = this.guardado.descargada;
    if (this.fase !== 'DESCARGADA' || !descargada) {
      throw new ErrorDominio('ACTUALIZACION_INVALIDA', 'Primero descargá la actualización.');
    }
    const ruta = this.rutaDe(descargada.archivo);
    // Se vuelve a comprobar justo antes de ejecutar: el archivo pudo cambiar desde que se bajó.
    const valido = await sha512DeArchivo(ruta).then(
      (hash) => hash === descargada.sha512,
      () => false,
    );
    if (!valido) {
      fs.rmSync(ruta, { force: true });
      this.guardar({ descargada: null });
      this.fase = this.manifiesto ? 'DISPONIBLE' : 'SIN_BUSCAR';
      throw new ErrorDominio('ACTUALIZACION_INVALIDA', 'El instalador guardado cambió o se dañó. Se descartó: descargalo de nuevo.');
    }
    this.fase = 'INSTALANDO';
    try {
      await this.opciones.antesDeInstalar();
    } catch (error) {
      this.fase = 'DESCARGADA';
      const detalle = error instanceof ErrorDominio ? ` ${error.message}` : '';
      throw new ErrorDominio('ACTUALIZACION_INVALIDA', `No se pudo hacer la copia de los datos, así que no se instaló la actualización.${detalle}`);
    }
    this.guardar({
      instalando: {
        version: descargada.version,
        archivo: descargada.archivo,
        sha512: descargada.sha512,
        desde: this.opciones.versionActual,
        en: this.ahora().toISOString(),
      },
    });
    this.opciones.registrar?.('Instalando actualización', { desde: this.opciones.versionActual, hacia: descargada.version });
    this.opciones.ejecutarInstalador(ruta, ARGUMENTOS_INSTALADOR);
    return this.estado();
  }

  /** Mientras se instala, lo que se registre se perdería al cerrarse: solo consultas. */
  bloqueo(canal: Canal): ErrorDominio | null {
    if (this.fase === 'INSTALANDO' && !PERMITIDOS_SIN_ESPACIO.has(canal)) {
      return new ErrorDominio('ACTUALIZANDO', 'Kiosquito se está actualizando y se va a cerrar en unos segundos.');
    }
    return null;
  }
}
