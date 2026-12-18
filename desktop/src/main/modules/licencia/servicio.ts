/**
 * Licencia en la app (reglas decididas el 15/12/2026, plan sección 10.9).
 *
 * - Una licencia es de una sola PC: el documento firmado lleva la huella y se compara con la de
 *   esta PC en cada inicio (2 de 3 componentes).
 * - Prueba de 7 días por PC, pedida con Internet y email. El vencimiento lo fija el servidor y
 *   atrasar el reloj no suma días: se usa la fecha más alta que se vio (o la del servidor).
 * - Revisión periódica: se intenta cuando hay Internet; nunca bloquea por falta de conexión.
 * - Sin licencia vigente: modo consulta. Se ven los datos y se pueden hacer y restaurar copias,
 *   pero no se registran operaciones nuevas (lo aplica el procesador IPC con `bloqueo`).
 * - El archivo de licencia está fuera de la base: una copia de seguridad no lo lleva, así que
 *   restaurar en otra PC no traslada la licencia.
 */
import fs from 'fs';
import path from 'path';

import { PERMITIDOS_SIN_ESPACIO } from '../../../shared/contratos';
import type { Canal } from '../../../shared/canales';
import { ErrorDominio } from '../../../shared/errores';
import type { EstadoLicencia } from '../../../shared/modelos';
import type { RepositorioComercio } from '../comercio/repositorio';
import { esMismaPc, type DocumentoFirmado, type HuellaPc, type Verificador } from './documento';

const DIA_MS = 24 * 60 * 60 * 1000;
/** Cada cuánto se anota, como mucho, la fecha más alta vista (protección contra atrasar el reloj). */
const ANOTAR_FECHA_CADA_MS = 60 * 60 * 1000;

export interface RespuestaHttp {
  estado: number;
  datos: unknown;
}

export interface TransporteLicencias {
  post: (ruta: string, cuerpo: unknown) => Promise<RespuestaHttp>;
}

interface Guardado {
  documento: string | null;
  baja: string | null;
  /** Fecha más alta vista (reloj de la PC o emisión del servidor): atrasar el reloj no sirve. */
  fechaMaxima: string | null;
  ultimaRevision: string | null;
}

const VACIO: Guardado = { documento: null, baja: null, fechaMaxima: null, ultimaRevision: null };

/** Canales disponibles en modo consulta: lo que no escribe datos comerciales, las copias y la licencia. */
const PERMITIDOS_SIN_LICENCIA: ReadonlySet<Canal> = new Set<Canal>([
  ...PERMITIDOS_SIN_ESPACIO,
  'respaldos:configurar',
  'respaldos:cambiarContrasena',
  'respaldos:nuevaClave',
  'licencia:estado',
  'licencia:activar',
  'licencia:probar',
  'licencia:revisar',
  // Una actualización puede ser justamente lo que resuelve un problema: no depende de la licencia.
  'actualizaciones:descargar',
  'actualizaciones:instalar',
]);

export interface OpcionesLicencia {
  archivo: string;
  verificador: Verificador;
  huella: () => Promise<HuellaPc | null>;
  transporte: TransporteLicencias | null;
  app: { version: string; variante: 'moderno' | 'clasico' };
  ahora?: () => Date;
  registrar?: (mensaje: string, datos?: unknown) => void;
  /**
   * Compilación de medición (etapa 11): funciona sin licencia hasta esta fecha y después queda en
   * modo consulta. Nunca se usa en los instaladores que se distribuyen.
   */
  medicionHasta?: string | null;
}

interface ContextoRol {
  rol: 'OWNER' | 'EMPLOYEE' | null;
}

export class ServicioLicencia {
  private guardado: Guardado;
  private huella: HuellaPc | null | undefined;
  private escrituras: Promise<void> = Promise.resolve();
  private estadoActual: EstadoLicencia | null = null;
  private readonly ahora: () => Date;

  constructor(
    private readonly comercio: RepositorioComercio,
    private readonly opciones: OpcionesLicencia,
  ) {
    this.ahora = opciones.ahora ?? (() => new Date());
    this.guardado = this.leerArchivo();
  }

  /* ---------------------------------------------------------------- */
  /* Archivo                                                           */
  /* ---------------------------------------------------------------- */

  private leerArchivo(): Guardado {
    try {
      const datos = JSON.parse(fs.readFileSync(this.opciones.archivo, 'utf8')) as Partial<Guardado>;
      return { ...VACIO, ...datos };
    } catch {
      return { ...VACIO };
    }
  }

  /** Escritura atómica: archivo temporal, forzado al disco y renombrado. */
  private guardar(cambios: Partial<Guardado>): void {
    this.guardado = { ...this.guardado, ...cambios };
    fs.mkdirSync(path.dirname(this.opciones.archivo), { recursive: true });
    const temporal = `${this.opciones.archivo}.part`;
    const descriptor = fs.openSync(temporal, 'w');
    try {
      fs.writeSync(descriptor, JSON.stringify(this.guardado));
      fs.fsyncSync(descriptor);
    } finally {
      fs.closeSync(descriptor);
    }
    fs.renameSync(temporal, this.opciones.archivo);
  }

  /**
   * La fecha más alta vista se anota sin frenar el proceso principal: forzar el disco es lento
   * cuando el disco está ocupado (en la máquina virtual de referencia llegó a 15 s, con todo
   * Kiosquito detenido mientras tanto; etapa 11). Las escrituras van en fila y usan otro archivo
   * temporal que guardar(), así no se pisan.
   */
  private anotarFechaMaxima(fecha: string): void {
    this.guardado = { ...this.guardado, fechaMaxima: fecha };
    const archivo = this.opciones.archivo;
    this.escrituras = this.escrituras
      .then(async () => {
        // Lo guardado en el momento de escribir, no al pedirlo: si en el medio se activó una
        // licencia (guardar(), sincrónico), esta escritura la incluye en vez de pisarla.
        const contenido = JSON.stringify(this.guardado);
        await fs.promises.mkdir(path.dirname(archivo), { recursive: true });
        const temporal = `${archivo}.fecha.part`;
        const manejador = await fs.promises.open(temporal, 'w');
        try {
          await manejador.writeFile(contenido);
          await manejador.sync();
        } finally {
          await manejador.close();
        }
        await fs.promises.rename(temporal, archivo);
      })
      .catch((error: unknown) => this.opciones.registrar?.('No se pudo anotar la fecha de la licencia', error));
  }

  /** Para las pruebas y el cierre: termina de escribir lo que quedó en la fila. */
  escriturasPendientes(): Promise<void> {
    return this.escrituras;
  }

  /* ---------------------------------------------------------------- */
  /* Estado                                                            */
  /* ---------------------------------------------------------------- */

  private async huellaActual(): Promise<HuellaPc | null> {
    if (this.huella === undefined) {
      try {
        this.huella = await this.opciones.huella();
      } catch (error) {
        this.opciones.registrar?.('No se pudo leer la huella de la PC', error);
        this.huella = null;
      }
    }
    return this.huella;
  }

  /** "Ahora" que no retrocede: el mayor entre el reloj, la fecha más alta vista y la emisión del servidor. */
  private ahoraEfectivo(documento: DocumentoFirmado | null): number {
    const reloj = this.ahora().getTime();
    const maxima = this.guardado.fechaMaxima ? Date.parse(this.guardado.fechaMaxima) : 0;
    const emitido = documento ? Date.parse(documento.emitido) : 0;
    const efectivo = Math.max(reloj, maxima, emitido);
    // Se anota como mucho una vez por hora y en segundo plano (ver anotarFechaMaxima).
    if (efectivo - maxima > ANOTAR_FECHA_CADA_MS) this.anotarFechaMaxima(new Date(efectivo).toISOString());
    return efectivo;
  }

  async estado(): Promise<EstadoLicencia> {
    const huella = await this.huellaActual();
    const documento = this.opciones.verificador.leer(this.guardado.documento);
    const baja = this.opciones.verificador.leer(this.guardado.baja);
    const base: EstadoLicencia = {
      modo: 'SIN_LICENCIA',
      puedeOperar: false,
      edicion: null,
      clase: null,
      titular: null,
      venceEn: null,
      diasRestantes: null,
      ultimaRevision: this.guardado.ultimaRevision,
      motivoBaja: null,
      servidorConfigurado: this.opciones.verificador.hayClaves && this.opciones.transporte !== null,
    };
    let estado: EstadoLicencia = base;
    if (this.opciones.medicionHasta) {
      const restante = Date.parse(this.opciones.medicionHasta) - this.ahoraEfectivo(null);
      estado = {
        ...base,
        modo: 'MEDICION',
        puedeOperar: restante > 0,
        titular: 'Compilación de medición',
        venceEn: this.opciones.medicionHasta,
        diasRestantes: Math.max(0, Math.ceil(restante / DIA_MS)),
      };
    } else if (huella === null) {
      estado = { ...base, modo: 'SIN_HUELLA' };
    } else if (documento && documento.tipo !== 'BAJA') {
      const titular = documento.tipo === 'LICENCIA' ? documento.cliente : documento.email;
      if (!esMismaPc(documento.huella, huella)) {
        estado = { ...base, modo: 'OTRA_PC', titular };
      } else if (baja?.tipo === 'BAJA' && baja.id === documento.id) {
        estado = { ...base, modo: 'BAJA', titular, motivoBaja: baja.motivo };
      } else if (documento.tipo === 'LICENCIA') {
        estado = { ...base, modo: 'ACTIVA', puedeOperar: true, edicion: documento.edicion, clase: documento.clase, titular };
      } else {
        const vence = Date.parse(documento.vence);
        const restante = vence - this.ahoraEfectivo(documento);
        estado =
          restante > 0
            ? { ...base, modo: 'PRUEBA', puedeOperar: true, edicion: 'MVP', titular, venceEn: documento.vence, diasRestantes: Math.ceil(restante / DIA_MS) }
            : { ...base, modo: 'PRUEBA_VENCIDA', titular, venceEn: documento.vence, diasRestantes: 0 };
      }
    }
    this.estadoActual = estado;
    return estado;
  }

  /**
   * Control previo a cada canal (procesador IPC). Usa el último estado calculado; al iniciar,
   * hasta que se lee la huella de la PC, las operaciones nuevas esperan.
   */
  bloqueo(canal: Canal): ErrorDominio | null {
    if (PERMITIDOS_SIN_LICENCIA.has(canal)) return null;
    const estado = this.estadoActual;
    if (estado === null) {
      return new ErrorDominio('LICENCIA_VERIFICANDO', 'Kiosquito está verificando la licencia. Probá de nuevo en unos segundos.');
    }
    if (estado.puedeOperar) {
      // La prueba puede vencer con la app abierta: se recalcula en el momento.
      if (estado.modo === 'PRUEBA' && estado.venceEn && Date.parse(estado.venceEn) <= this.ahoraEfectivo(null)) {
        this.estadoActual = { ...estado, modo: 'PRUEBA_VENCIDA', puedeOperar: false, diasRestantes: 0 };
      } else if (estado.modo === 'MEDICION' && estado.venceEn && Date.parse(estado.venceEn) <= this.ahoraEfectivo(null)) {
        this.estadoActual = { ...estado, puedeOperar: false, diasRestantes: 0 };
      } else {
        return null;
      }
    }
    const motivos: Record<string, string> = {
      PRUEBA_VENCIDA: 'Terminó la prueba gratis.',
      BAJA: 'La licencia de esta PC fue dada de baja.',
      OTRA_PC: 'La licencia guardada es de otra computadora.',
      SIN_HUELLA: 'No se pudieron leer los datos de esta computadora para verificar la licencia.',
      MEDICION: 'Venció la compilación de medición.',
    };
    const motivo = motivos[this.estadoActual!.modo] ?? 'Esta PC no tiene una licencia activa.';
    return new ErrorDominio(
      'SIN_LICENCIA',
      `${motivo} Kiosquito está en modo consulta: podés ver los datos y hacer copias, pero no registrar operaciones nuevas. Activá una licencia desde Ajustes.`,
    );
  }

  /* ---------------------------------------------------------------- */
  /* Activar, probar y revisar                                         */
  /* ---------------------------------------------------------------- */

  private exigirPermiso(contexto: ContextoRol): void {
    if (contexto.rol !== 'OWNER' && this.comercio.configurado()) {
      throw new ErrorDominio('NO_AUTORIZADO', 'Solo el propietario puede activar la licencia.');
    }
  }

  private async pedir(ruta: string, cuerpo: unknown): Promise<{ documento: string; estado: string }> {
    const transporte = this.opciones.transporte;
    if (!transporte || !this.opciones.verificador.hayClaves) {
      throw new ErrorDominio('SIN_CONEXION', 'Esta compilación de Kiosquito no tiene configurado el servidor de licencias.');
    }
    let respuesta: RespuestaHttp;
    try {
      respuesta = await transporte.post(ruta, cuerpo);
    } catch (error) {
      this.opciones.registrar?.('Sin conexión con el servidor de licencias', error);
      throw new ErrorDominio(
        'SIN_CONEXION',
        'No se pudo conectar con el servidor de licencias. Revisá la conexión a Internet (podés compartir la del celular) y probá de nuevo.',
      );
    }
    const datos = respuesta.datos as { documento?: unknown; estado?: unknown; error?: { codigo?: unknown; mensaje?: unknown } } | null;
    if (respuesta.estado !== 200 || typeof datos?.documento !== 'string') {
      const mensaje = typeof datos?.error?.mensaje === 'string' ? datos.error.mensaje : 'El servidor de licencias no aceptó el pedido.';
      throw new ErrorDominio(respuesta.estado === 429 ? 'DEMASIADOS_INTENTOS' : 'LICENCIA_RECHAZADA', mensaje);
    }
    return { documento: datos.documento, estado: String(datos.estado ?? '') };
  }

  /** Comprueba que lo que devolvió el servidor esté firmado y sea para esta PC antes de guardarlo. */
  private aceptar(texto: string, huella: HuellaPc, tipos: Array<DocumentoFirmado['tipo']>): DocumentoFirmado {
    const documento = this.opciones.verificador.leer(texto);
    if (!documento || !tipos.includes(documento.tipo) || !esMismaPc(documento.huella, huella)) {
      throw new ErrorDominio('LICENCIA_RECHAZADA', 'La respuesta del servidor de licencias no es válida.');
    }
    return documento;
  }

  private async exigirHuella(): Promise<HuellaPc> {
    const huella = await this.huellaActual();
    if (!huella) throw new ErrorDominio('LICENCIA_RECHAZADA', 'No se pudieron leer los datos de esta computadora.');
    return huella;
  }

  async activar(clave: string, contexto: ContextoRol): Promise<EstadoLicencia> {
    this.exigirPermiso(contexto);
    const huella = await this.exigirHuella();
    const { documento } = await this.pedir('/api/v1/activar', { clave, huella, app: this.opciones.app });
    this.aceptar(documento, huella, ['LICENCIA']);
    this.guardar({ documento, baja: null, ultimaRevision: this.ahora().toISOString() });
    return this.estado();
  }

  async probar(email: string, contexto: ContextoRol): Promise<EstadoLicencia> {
    this.exigirPermiso(contexto);
    const actual = await this.estado();
    if (actual.modo === 'ACTIVA') throw new ErrorDominio('LICENCIA_RECHAZADA', 'Esta PC ya tiene una licencia activa.');
    const huella = await this.exigirHuella();
    const { documento } = await this.pedir('/api/v1/prueba', { email, huella, app: this.opciones.app });
    this.aceptar(documento, huella, ['PRUEBA']);
    this.guardar({ documento, baja: null, ultimaRevision: this.ahora().toISOString() });
    return this.estado();
  }

  /**
   * Revisión con el servidor. `silenciosa` (la de fondo) no lanza errores: sin Internet, todo
   * sigue igual. La que pide el propietario sí informa si no hubo conexión.
   */
  async revisar(silenciosa = false): Promise<EstadoLicencia> {
    const huella = await this.huellaActual();
    const documento = this.opciones.verificador.leer(this.guardado.documento);
    if (!huella || !documento || documento.tipo === 'BAJA' || !esMismaPc(documento.huella, huella)) return this.estado();
    try {
      const respuesta = await this.pedir('/api/v1/revisar', { documento: this.guardado.documento, huella });
      const nuevo = this.aceptar(respuesta.documento, huella, ['LICENCIA', 'PRUEBA', 'BAJA']);
      const ahora = this.ahora().toISOString();
      if (nuevo.tipo === 'BAJA') {
        if (nuevo.id === documento.id) this.guardar({ baja: respuesta.documento, ultimaRevision: ahora });
      } else if (nuevo.id === documento.id) {
        this.guardar({ documento: respuesta.documento, ultimaRevision: ahora });
      }
    } catch (error) {
      if (!silenciosa) throw error;
      this.opciones.registrar?.('Revisión de licencia sin éxito', error instanceof Error ? error.message : error);
    }
    return this.estado();
  }
}
