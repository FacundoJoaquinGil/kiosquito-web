/**
 * Copias de seguridad cifradas, restauración y control del espacio en disco.
 *
 * - Manuales (botón) y automáticas (una por día y al cerrar la caja).
 * - Destino: la carpeta que elija el propietario (pendrive, disco externo, carpeta sincronizada).
 *   Si no eligió ninguna, quedan en esta PC. Si la eligió pero no está conectada, la copia se
 *   guarda en esta PC como pendiente y se pasa sola cuando la carpeta vuelve a aparecer.
 * - Rotación: se conservan las últimas 7 automáticas por carpeta; las manuales nunca se borran.
 * - Restaurar: ver db/restauracion.ts. Solo el propietario, o en una instalación sin configurar.
 * - Disco: con muy poco espacio se rechazan operaciones nuevas (las consultas siguen).
 */
import { createHash } from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';

import { PERMITIDOS_SIN_ESPACIO, type EntradaValidada } from '../../../shared/contratos';
import type { Canal } from '../../../shared/canales';
import { ErrorDominio } from '../../../shared/errores';
import type {
  EstadoDisco,
  EstadoRespaldos,
  InfoCopia,
  NivelDisco,
  RespaldoRegistrado,
  TipoRespaldo,
} from '../../../shared/modelos';
import type { Base } from '../../db/conexion';
import { verificarBaseRestaurada, marcarRestauracionLista, sufijos, type DatosRestauracion } from '../../db/restauracion';
import { LimiteIntentos } from '../acceso/limite-intentos';
import type { RepositorioComercio } from '../comercio/repositorio';
import { RepositorioSistema } from '../sistema/repositorio';
import { EXTENSION, claveConPrivada, escribirCopia, leerCabecera, recorrerBloques, type Cabecera } from './formato';
import { abrirLlavero, cambiarContrasenaLlavero, crearLlavero, renovarRecuperacionLlavero } from './llavero';
import { RepositorioRespaldos, type RespaldoCompleto } from './repositorio';

export const AUTOMATICAS_CONSERVADAS = 7;
const DIA_MS = 24 * 60 * 60 * 1000;
const HORA_MS = 60 * 60 * 1000;
const MIB = 1024 * 1024;
/** Por debajo de esto no se registran operaciones nuevas. */
export const DISCO_CRITICO_BYTES = 100 * MIB;
/** Por debajo de esto se avisa (o del doble del tamaño de la base, si es mayor). */
export const DISCO_BAJO_BYTES = 1024 * MIB;
const VIGENCIA_DISCO_MS = 30_000;
/** Con el disco crítico, cada cuánto se puede volver a medir antes de una operación que escribe. */
const RELECTURA_CRITICO_MS = 3_000;
const CLAVE_LIMITE = 'copias';
const CLAVE_RESTAURACION = 'ultima_restauracion';

export interface RutasRespaldos {
  /** Archivo de la base. */
  base: string;
  /** Copias internas (previas a migrar o a restaurar sin copias configuradas). */
  internas: string;
  /** Copias guardadas en esta PC. */
  copias: string;
}

export interface OpcionesRespaldos {
  rutas: RutasRespaldos;
  versionApp: string;
  /** Última versión de esquema que conoce esta app. */
  versionEsquema: number;
  espacioLibre: (ruta: string) => Promise<number | null>;
  elegirCarpeta: () => Promise<string | null>;
  elegirArchivo: () => Promise<string | null>;
  /** Se llama con la restauración lista: la app tiene que reiniciarse. */
  reiniciar: () => void;
  ahora?: () => Date;
  limite?: LimiteIntentos;
  registrar?: (mensaje: string, datos?: unknown) => void;
  /** Tamaño máximo de base que se copia en memoria (por defecto, 1 GiB o un cuarto de la RAM). */
  memoriaMaxima?: number;
}

interface ContextoRol {
  rol: 'OWNER' | 'EMPLOYEE' | null;
}

function textoDeError(error: unknown): string {
  if (error instanceof ErrorDominio) return error.message;
  const codigo = (error as { code?: string } | null)?.code;
  if (codigo === 'ENOSPC') return 'No hay espacio suficiente en el destino.';
  if (codigo === 'EACCES' || codigo === 'EPERM' || codigo === 'EROFS') return 'No hay permiso para escribir en la carpeta.';
  if (codigo === 'ENOENT' || codigo === 'EIO' || codigo === 'ENODEV') return 'La carpeta se desconectó mientras se copiaba.';
  return 'No se pudo escribir la copia.';
}

function existeCarpeta(ruta: string | null): ruta is string {
  if (ruta === null) return false;
  try {
    return fs.statSync(ruta).isDirectory();
  } catch {
    return false;
  }
}

function tamano(ruta: string): number {
  try {
    return fs.statSync(ruta).size;
  } catch {
    return 0;
  }
}

const dos = (n: number) => String(n).padStart(2, '0');
const NOMBRES_TIPO: Record<TipoRespaldo, string> = {
  MANUAL: 'manual',
  AUTOMATICO: 'automatica',
  PREVIO_RESTAURACION: 'antes-de-restaurar',
  PREVIO_ACTUALIZACION: 'antes-de-actualizar',
};

function aSlug(texto: string | null): string {
  const slug = (texto ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 30);
  return slug === '' ? 'comercio' : slug;
}

/** SHA-256 de un archivo, leyéndolo de a 1 MiB. */
async function hashDeArchivo(ruta: string): Promise<string> {
  const hash = createHash('sha256');
  const archivo = await fs.promises.open(ruta, 'r');
  try {
    const buffer = Buffer.alloc(MIB);
    let posicion = 0;
    for (;;) {
      const { bytesRead } = await archivo.read(buffer, 0, buffer.length, posicion);
      if (bytesRead === 0) break;
      hash.update(buffer.subarray(0, bytesRead));
      posicion += bytesRead;
    }
  } finally {
    await archivo.close();
  }
  return hash.digest('hex');
}

/** Copia un archivo comprobando que llegó entero (SHA-256 del archivo cifrado). */
async function copiarComprobando(origen: string, destino: string, sha256: string | null): Promise<void> {
  const parcial = `${destino}.part`;
  const hash = createHash('sha256');
  const entrada = await fs.promises.open(origen, 'r');
  const salida = await fs.promises.open(parcial, 'w');
  try {
    const buffer = Buffer.alloc(MIB);
    let posicion = 0;
    for (;;) {
      const { bytesRead } = await entrada.read(buffer, 0, buffer.length, posicion);
      if (bytesRead === 0) break;
      const parte = buffer.subarray(0, bytesRead);
      hash.update(parte);
      let escrito = 0;
      while (escrito < bytesRead) escrito += (await salida.write(parte, escrito, bytesRead - escrito)).bytesWritten;
      posicion += bytesRead;
    }
    await salida.sync();
  } finally {
    await entrada.close();
    await salida.close();
  }
  try {
    const releido = await hashDeArchivo(parcial);
    if (releido !== hash.digest('hex') || (sha256 !== null && releido !== sha256)) throw new Error('La copia movida no coincide');
    await fs.promises.rename(parcial, destino);
  } catch (error) {
    await fs.promises.rm(parcial, { force: true });
    throw error;
  }
}

export class ServicioRespaldos {
  private readonly repositorio: RepositorioRespaldos;
  private readonly sistema: RepositorioSistema;
  private readonly ahora: () => Date;
  private readonly limite: LimiteIntentos;
  private readonly memoriaMaxima: number;
  private ocupado = false;
  private restauracionLista = false;
  private archivoElegido: { ruta: string; cabecera: Cabecera } | null = null;
  private discoCache: { estado: EstadoDisco; en: number } | null = null;
  private relecturaDisco: Promise<void> | null = null;

  constructor(
    private readonly db: Base,
    private readonly comercio: RepositorioComercio,
    private readonly opciones: OpcionesRespaldos,
  ) {
    this.repositorio = new RepositorioRespaldos(db);
    this.sistema = new RepositorioSistema(db);
    this.ahora = opciones.ahora ?? (() => new Date());
    this.limite = opciones.limite ?? new LimiteIntentos();
    this.memoriaMaxima = opciones.memoriaMaxima ?? Math.min(1024 * MIB, Math.floor(os.totalmem() / 4));
  }

  private get carpetaPendientes(): string {
    return path.join(this.opciones.rutas.copias, 'pendientes');
  }

  private registrar(mensaje: string, datos?: unknown): void {
    this.opciones.registrar?.(mensaje, datos);
  }

  private exigirConfig() {
    const config = this.repositorio.config();
    if (!config) {
      throw new ErrorDominio('RESPALDO_NO_CONFIGURADO', 'Primero configurá las copias de seguridad en Ajustes.');
    }
    return config;
  }

  private tamanoBase(): number {
    return tamano(this.opciones.rutas.base) + tamano(`${this.opciones.rutas.base}-wal`);
  }

  /* ---------------------------------------------------------------- */
  /* Estado                                                            */
  /* ---------------------------------------------------------------- */

  async estado(): Promise<EstadoRespaldos> {
    const config = this.repositorio.config();
    let restauracion: EstadoRespaldos['restauracion'] = null;
    try {
      const guardada = this.sistema.obtener(CLAVE_RESTAURACION);
      if (guardada) restauracion = JSON.parse(guardada) as DatosRestauracion;
    } catch {
      restauracion = null;
    }
    const carpetaDisponible = existeCarpeta(config?.carpeta ?? null);
    const pendientes = this.repositorio.pendientes().length;
    // Con el pendrive recién conectado no se espera a la tarea de cada 5 minutos: alcanza con
    // que alguien mire el estado (Inicio o Ajustes) para que las pendientes empiecen a pasar.
    if (carpetaDisponible && pendientes > 0 && !this.ocupado) {
      void this.pasarPendientes().catch((error) => this.registrar('No se pudieron pasar las copias pendientes', error));
    }
    return {
      configurado: config !== null,
      carpeta: config?.carpeta ?? null,
      carpetaDisponible,
      carpetaInterna: this.opciones.rutas.copias,
      automatico: config?.automatico ?? false,
      enCurso: this.ocupado,
      ultimaCorrecta: this.repositorio.ultimaCorrecta(),
      pendientes,
      ultimas: this.repositorio.ultimas(10).map(({ sha256: _hash, ...resto }) => resto),
      restauracion,
      disco: await this.disco(true),
    };
  }

  /* ---------------------------------------------------------------- */
  /* Configuración                                                     */
  /* ---------------------------------------------------------------- */

  async configurar(entrada: EntradaValidada<'respaldos:configurar'>): Promise<{ claveRecuperacion: string }> {
    if (this.repositorio.config()) {
      throw new ErrorDominio('YA_CONFIGURADO', 'Las copias ya están configuradas. Podés cambiar la contraseña desde Ajustes.');
    }
    const { llavero, claveRecuperacion } = await crearLlavero(entrada.contrasena);
    this.repositorio.crearConfig(llavero, this.ahora().toISOString());
    return { claveRecuperacion };
  }

  async elegirCarpeta(): Promise<EstadoRespaldos | null> {
    this.exigirConfig();
    const carpeta = await this.opciones.elegirCarpeta();
    if (carpeta === null) return null;
    const prueba = path.join(carpeta, `.kiosquito-prueba-${process.pid}`);
    try {
      fs.writeFileSync(prueba, 'prueba');
      fs.rmSync(prueba, { force: true });
    } catch {
      throw new ErrorDominio('ESPACIO_INSUFICIENTE', 'No se puede escribir en esa carpeta. Elegí otra (por ejemplo, un pendrive).');
    }
    this.repositorio.guardarCarpeta(path.resolve(carpeta), this.ahora().toISOString());
    void this.pasarPendientes().catch((error) => this.registrar('No se pudieron pasar las copias pendientes', error));
    return this.estado();
  }

  async ajustar(entrada: EntradaValidada<'respaldos:ajustar'>): Promise<EstadoRespaldos> {
    this.exigirConfig();
    const ahora = this.ahora().toISOString();
    if (entrada.automatico !== undefined) this.repositorio.guardarAutomatico(entrada.automatico, ahora);
    if (entrada.quitarCarpeta) this.repositorio.guardarCarpeta(null, ahora);
    return this.estado();
  }

  private async abrirConCredencial(llavero: Parameters<typeof abrirLlavero>[0], credencial: string, mensaje: string): Promise<Buffer> {
    const espera = this.limite.espera(CLAVE_LIMITE);
    if (espera > 0) {
      throw new ErrorDominio('DEMASIADOS_INTENTOS', `Demasiados intentos fallidos. Esperá ${Math.ceil(espera / 1000)} s y probá de nuevo.`);
    }
    const privada = await abrirLlavero(llavero, credencial);
    if (!privada) {
      this.limite.registrarFallo(CLAVE_LIMITE);
      throw new ErrorDominio('CREDENCIALES_INVALIDAS', mensaje);
    }
    this.limite.registrarAcierto(CLAVE_LIMITE);
    return privada;
  }

  /** Las copias ya hechas siguen abriéndose con la contraseña que tenían; las nuevas, con la nueva. */
  async cambiarContrasena(entrada: EntradaValidada<'respaldos:cambiarContrasena'>): Promise<null> {
    const config = this.exigirConfig();
    const privada = await this.abrirConCredencial(
      config.llavero,
      entrada.credencial,
      'La contraseña actual de las copias (o la clave de recuperación) no es correcta.',
    );
    try {
      this.repositorio.guardarLlavero(await cambiarContrasenaLlavero(config.llavero, privada, entrada.nueva), this.ahora().toISOString());
    } finally {
      privada.fill(0);
    }
    return null;
  }

  async nuevaClave(entrada: EntradaValidada<'respaldos:nuevaClave'>): Promise<{ claveRecuperacion: string }> {
    const config = this.exigirConfig();
    const privada = await this.abrirConCredencial(config.llavero, entrada.contrasena, 'La contraseña de las copias no es correcta.');
    try {
      const { llavero, claveRecuperacion } = renovarRecuperacionLlavero(config.llavero, privada);
      this.repositorio.guardarLlavero(llavero, this.ahora().toISOString());
      return { claveRecuperacion };
    } finally {
      privada.fill(0);
    }
  }

  /* ---------------------------------------------------------------- */
  /* Crear copias                                                      */
  /* ---------------------------------------------------------------- */

  async crear(): Promise<RespaldoRegistrado> {
    const { sha256: _hash, ...copia } = await this.hacerCopia('MANUAL');
    return copia;
  }

  private nombreArchivo(tipo: TipoRespaldo, carpetas: string[]): string {
    const f = this.ahora();
    const fecha = `${f.getFullYear()}-${dos(f.getMonth() + 1)}-${dos(f.getDate())}_${dos(f.getHours())}-${dos(f.getMinutes())}-${dos(f.getSeconds())}`;
    const base = `kiosquito_${aSlug(this.comercio.obtener()?.nombre ?? null)}_${fecha}_${NOMBRES_TIPO[tipo]}`;
    for (let n = 1; ; n++) {
      const nombre = `${base}${n === 1 ? '' : `-${n}`}${EXTENSION}`;
      if (carpetas.every((carpeta) => !fs.existsSync(path.join(carpeta, nombre)))) return nombre;
    }
  }

  private fallar(tipo: TipoRespaldo, error: ErrorDominio): never {
    const ahora = this.ahora().toISOString();
    const id = this.repositorio.iniciar(tipo, ahora);
    this.repositorio.terminar(id, { estado: 'ERROR', error: error.message }, ahora);
    throw error;
  }

  /**
   * Hace una copia. Exclusiva: si ya hay una en curso, falla con RESPALDO_EN_CURSO.
   * Con `yaOcupado` la llama una operación que ya tomó el turno (restaurar).
   */
  private async hacerCopia(tipo: TipoRespaldo, yaOcupado = false): Promise<RespaldoCompleto> {
    const config = this.exigirConfig();
    if (!yaOcupado) {
      if (this.ocupado) throw new ErrorDominio('RESPALDO_EN_CURSO', 'Ya se está haciendo una copia. Esperá unos segundos.');
      this.ocupado = true;
    }
    try {
      const baseBytes = this.tamanoBase();
      if (baseBytes > this.memoriaMaxima) {
        this.fallar(
          tipo,
          new ErrorDominio(
            'BASE_DEMASIADO_GRANDE',
            `Los datos ocupan ${Math.round(baseBytes / MIB)} MB y esta PC no tiene memoria suficiente para copiarlos de forma segura. Avisá al soporte.`,
          ),
        );
      }
      const necesario = Math.ceil(baseBytes * 1.1) + 20 * MIB;
      const externa = existeCarpeta(config.carpeta) ? config.carpeta : null;
      const local = config.carpeta === null ? this.opciones.rutas.copias : this.carpetaPendientes;

      // Instantánea consistente en memoria: no se escribe ningún archivo sin cifrar.
      const datos = this.db.serialize();
      const metadatos = {
        creada: this.ahora().toISOString(),
        tipo,
        comercio: this.comercio.obtener()?.nombre ?? null,
        versionApp: this.opciones.versionApp,
        versionEsquema: Number(this.db.pragma('user_version', { simple: true })),
      };
      const nombre = this.nombreArchivo(tipo, [externa ?? local, local]);
      const id = this.repositorio.iniciar(tipo, metadatos.creada);

      const intentar = async (carpeta: string): Promise<{ bytes: number; sha256: string }> => {
        // Solo si falta: en Node 16 (Electron 22) mkdir recursivo sobre la raíz de una unidad,
        // como "E:\\" de un pendrive, falla con EPERM aunque exista (etapa 11, Windows 7).
        if (!fs.existsSync(carpeta)) fs.mkdirSync(carpeta, { recursive: true });
        const libre = await this.opciones.espacioLibre(carpeta);
        if (libre !== null && libre < necesario) {
          throw new ErrorDominio(
            'ESPACIO_INSUFICIENTE',
            `No hay espacio suficiente en ${carpeta} (hacen falta ${Math.ceil(necesario / MIB)} MB).`,
          );
        }
        return escribirCopia(datos, config.llavero, metadatos, path.join(carpeta, nombre));
      };

      let carpeta = externa ?? local;
      let estado: 'OK' | 'PENDIENTE' = externa !== null || config.carpeta === null ? 'OK' : 'PENDIENTE';
      let escrita: { bytes: number; sha256: string };
      try {
        try {
          escrita = await intentar(carpeta);
        } catch (error) {
          // Si falló el pendrive (lleno, desconectado a mitad), la copia queda en esta PC como pendiente.
          if (externa === null) throw error;
          this.registrar('No se pudo escribir en la carpeta elegida; se guarda como pendiente', error);
          carpeta = this.carpetaPendientes;
          estado = 'PENDIENTE';
          escrita = await intentar(carpeta);
        }
      } catch (error) {
        const mensaje = textoDeError(error);
        this.repositorio.terminar(id, { estado: 'ERROR', error: mensaje }, this.ahora().toISOString());
        this.registrar('No se pudo hacer la copia', error);
        throw error instanceof ErrorDominio ? error : new ErrorDominio('ESPACIO_INSUFICIENTE', mensaje);
      }

      this.repositorio.terminar(
        id,
        { estado, archivo: nombre, carpeta, tamanoBytes: escrita.bytes, sha256: escrita.sha256 },
        this.ahora().toISOString(),
      );
      if (estado === 'OK') this.rotar(carpeta);
      return this.repositorio.obtener(id)!;
    } finally {
      if (!yaOcupado) this.ocupado = false;
    }
  }

  /** Deja las últimas 7 automáticas de una carpeta. Solo borra archivos que hizo Kiosquito. */
  private rotar(carpeta: string): void {
    for (const vieja of this.repositorio.automaticasEn(carpeta).slice(AUTOMATICAS_CONSERVADAS)) {
      if (vieja.archivo && vieja.archivo.startsWith('kiosquito_') && vieja.archivo.endsWith(EXTENSION)) {
        try {
          fs.rmSync(path.join(carpeta, vieja.archivo), { force: true });
        } catch (error) {
          this.registrar('No se pudo borrar una copia automática vieja', error);
          continue;
        }
      }
      this.repositorio.marcarRotado(vieja.id);
    }
  }

  /** Pasa a la carpeta elegida las copias que quedaron pendientes en esta PC. */
  async pasarPendientes(): Promise<number> {
    const config = this.repositorio.config();
    if (!config || !existeCarpeta(config.carpeta) || this.ocupado) return 0;
    const pendientes = this.repositorio.pendientes();
    if (pendientes.length === 0) return 0;
    this.ocupado = true;
    let pasadas = 0;
    try {
      for (const copia of pendientes) {
        if (!copia.archivo || !copia.carpeta) continue;
        const origen = path.join(copia.carpeta, copia.archivo);
        if (!fs.existsSync(origen)) {
          this.repositorio.terminar(copia.id, { ...copia, estado: 'ERROR', error: 'El archivo pendiente ya no está en esta PC.' }, this.ahora().toISOString());
          continue;
        }
        const libre = await this.opciones.espacioLibre(config.carpeta);
        if (libre !== null && libre < (copia.tamanoBytes ?? 0) + 20 * MIB) break;
        try {
          await copiarComprobando(origen, path.join(config.carpeta, copia.archivo), copia.sha256);
        } catch (error) {
          this.registrar('No se pudo pasar una copia pendiente', error);
          break;
        }
        // Recién con la copia comprobada en el destino se borra la de esta PC.
        this.repositorio.moverA(copia.id, config.carpeta, this.ahora().toISOString());
        fs.rmSync(origen, { force: true });
        pasadas++;
      }
      if (pasadas > 0) this.rotar(config.carpeta);
    } finally {
      this.ocupado = false;
    }
    return pasadas;
  }

  /* ---------------------------------------------------------------- */
  /* Tareas de fondo                                                   */
  /* ---------------------------------------------------------------- */

  /** Al iniciar: copias cortadas por un apagón y archivos .part que quedaron a medias. */
  alIniciar(): void {
    const cerradas = this.repositorio.cerrarInterrumpidas(this.ahora().toISOString());
    if (cerradas > 0) this.registrar('Copias interrumpidas en la sesión anterior', { cerradas });
    const config = this.repositorio.config();
    const carpetas = [this.opciones.rutas.copias, this.carpetaPendientes, ...(existeCarpeta(config?.carpeta ?? null) ? [config!.carpeta!] : [])];
    for (const carpeta of carpetas) {
      try {
        for (const nombre of fs.readdirSync(carpeta)) {
          if (nombre.startsWith('kiosquito_') && nombre.endsWith(`${EXTENSION}.part`)) fs.rmSync(path.join(carpeta, nombre), { force: true });
        }
      } catch {
        // La carpeta no existe todavía.
      }
    }
    fs.rmSync(this.opciones.rutas.base + sufijos.preparando, { force: true });
  }

  /** Copia automática si corresponde. Devuelve la copia hecha o null. */
  async automatica(minimoDesdeUltima = DIA_MS): Promise<RespaldoRegistrado | null> {
    const config = this.repositorio.config();
    if (!config?.automatico || this.ocupado || this.restauracionLista) return null;
    const ahora = this.ahora().getTime();
    const ultima = this.repositorio.ultimaCorrecta();
    if (ultima !== null && ahora - new Date(ultima).getTime() < minimoDesdeUltima) return null;
    // Tras un error no se reintenta enseguida: una vez por hora.
    const intento = this.repositorio.ultimoIntento();
    if (intento !== null && intento !== ultima && ahora - new Date(intento).getTime() < HORA_MS) return null;
    try {
      const { sha256: _hash, ...copia } = await this.hacerCopia('AUTOMATICO');
      return copia;
    } catch (error) {
      this.registrar('Falló la copia automática', error);
      return null;
    }
  }

  /** Cada pocos minutos: espacio en disco, pendientes y copia diaria. */
  async tarea(): Promise<void> {
    await this.disco(true);
    await this.pasarPendientes().catch((error) => this.registrar('No se pudieron pasar las copias pendientes', error));
    await this.automatica();
  }

  /** Al cerrar la caja, una copia del día (si no hubo otra en la última hora). */
  alCerrarCaja(): void {
    void this.automatica(HORA_MS);
  }

  /* ---------------------------------------------------------------- */
  /* Disco                                                             */
  /* ---------------------------------------------------------------- */

  async disco(forzar = false): Promise<EstadoDisco> {
    const ahora = Date.now();
    if (!forzar && this.discoCache && ahora - this.discoCache.en < VIGENCIA_DISCO_MS) return this.discoCache.estado;
    const baseBytes = this.tamanoBase();
    const libreBytes = await this.opciones.espacioLibre(path.dirname(this.opciones.rutas.base));
    let nivel: NivelDisco = 'DESCONOCIDO';
    if (libreBytes !== null) {
      nivel = libreBytes < DISCO_CRITICO_BYTES ? 'CRITICO' : libreBytes < Math.max(DISCO_BAJO_BYTES, baseBytes * 2) ? 'BAJO' : 'OK';
    }
    const estado: EstadoDisco = { nivel, libreBytes, baseBytes };
    this.discoCache = { estado, en: ahora };
    return estado;
  }

  /**
   * Con el disco en «crítico», antes de rechazar algo que escribe se vuelve a medir el espacio (a lo
   * sumo cada pocos segundos): así, apenas se libera lugar, la próxima venta pasa sin esperar al
   * control periódico ni reiniciar (etapa 11).
   */
  async antesDelBloqueo(canal: Canal): Promise<void> {
    const cache = this.discoCache;
    if (cache?.estado.nivel !== 'CRITICO' || PERMITIDOS_SIN_ESPACIO.has(canal)) return;
    if (Date.now() - cache.en < RELECTURA_CRITICO_MS) return;
    this.relecturaDisco ??= this.disco(true)
      .then(() => undefined, () => undefined)
      .finally(() => {
        this.relecturaDisco = null;
      });
    await this.relecturaDisco;
  }

  /**
   * Control previo a cada canal (lo usa el procesador IPC). Con el disco casi lleno o con una
   * restauración lista para aplicarse, se rechazan las operaciones que escriben.
   */
  bloqueo(canal: Canal): ErrorDominio | null {
    // Con la restauración lista, lo que se registre se perdería al reiniciar: solo consultas.
    if (this.restauracionLista && (!PERMITIDOS_SIN_ESPACIO.has(canal) || canal.startsWith('respaldos:'))) {
      return new ErrorDominio('RESPALDO_EN_CURSO', 'Se está restaurando una copia. Kiosquito se va a reiniciar.');
    }
    if (this.discoCache?.estado.nivel === 'CRITICO' && !PERMITIDOS_SIN_ESPACIO.has(canal)) {
      const libre = Math.round((this.discoCache.estado.libreBytes ?? 0) / MIB);
      return new ErrorDominio(
        'DISCO_LLENO',
        `Queda muy poco espacio en el disco (${libre} MB). Para proteger los datos no se registran operaciones nuevas hasta liberar espacio. Las consultas siguen disponibles.`,
      );
    }
    return null;
  }

  /* ---------------------------------------------------------------- */
  /* Restaurar                                                         */
  /* ---------------------------------------------------------------- */

  private exigirPuedeRestaurar(contexto: ContextoRol): void {
    if (contexto.rol !== 'OWNER' && this.comercio.configurado()) {
      throw new ErrorDominio('NO_AUTORIZADO', 'Solo el propietario puede restaurar una copia.');
    }
  }

  async elegirArchivo(contexto: ContextoRol): Promise<InfoCopia | null> {
    this.exigirPuedeRestaurar(contexto);
    const ruta = await this.opciones.elegirArchivo();
    if (ruta === null) return null;
    const { cabecera } = await leerCabecera(ruta);
    this.archivoElegido = { ruta, cabecera };
    return {
      archivo: path.basename(ruta),
      creada: cabecera.creada,
      tipo: cabecera.tipo,
      comercio: cabecera.comercio,
      versionApp: cabecera.versionApp,
      versionEsquema: cabecera.versionEsquema,
      tamanoBytes: cabecera.tamano,
    };
  }

  async restaurar(entrada: EntradaValidada<'respaldos:restaurar'>, contexto: ContextoRol): Promise<{ reinicio: true }> {
    this.exigirPuedeRestaurar(contexto);
    const elegido = this.archivoElegido;
    if (!elegido) throw new ErrorDominio('SIN_ARCHIVO', 'Primero elegí el archivo de la copia.');
    if (this.restauracionLista) throw new ErrorDominio('RESPALDO_EN_CURSO', 'Ya hay una restauración lista. Kiosquito se va a reiniciar.');
    if (this.ocupado) throw new ErrorDominio('RESPALDO_EN_CURSO', 'Se está haciendo una copia. Esperá unos segundos y volvé a intentar.');
    const { ruta, cabecera } = elegido;
    if (cabecera.versionEsquema > this.opciones.versionEsquema) {
      throw new ErrorDominio('BASE_MAS_NUEVA', 'La copia se hizo con una versión más nueva de Kiosquito. Actualizá el programa y volvé a intentar.');
    }
    const privada = await this.abrirConCredencial(
      cabecera.llavero,
      entrada.credencial,
      'La contraseña o la clave de recuperación no corresponden a esta copia.',
    );
    let clave: Buffer;
    try {
      clave = claveConPrivada(cabecera, privada);
    } finally {
      privada.fill(0);
    }

    if (this.ocupado) {
      clave.fill(0);
      throw new ErrorDominio('RESPALDO_EN_CURSO', 'Se está haciendo una copia. Esperá unos segundos y volvé a intentar.');
    }
    this.ocupado = true;
    const preparada = this.opciones.rutas.base + sufijos.preparando;
    try {
      const libre = await this.opciones.espacioLibre(path.dirname(this.opciones.rutas.base));
      const necesario = cabecera.tamano * 2 + this.tamanoBase() + 50 * MIB;
      if (libre !== null && libre < necesario) {
        throw new ErrorDominio('ESPACIO_INSUFICIENTE', `No hay espacio suficiente en el disco para restaurar (hacen falta ${Math.ceil(necesario / MIB)} MB).`);
      }

      // Antes de reemplazar nada, una copia de los datos actuales.
      await this.copiaPrevia();

      // Se descifra dentro de la carpeta de datos, con la misma protección que la base.
      fs.rmSync(preparada, { force: true });
      const archivo = await fs.promises.open(preparada, 'wx');
      try {
        await recorrerBloques(ruta, clave, async (parte) => {
          let escrito = 0;
          while (escrito < parte.length) escrito += (await archivo.write(parte, escrito, parte.length - escrito)).bytesWritten;
        });
        await archivo.sync();
      } finally {
        await archivo.close();
      }
      verificarBaseRestaurada(preparada, this.opciones.versionEsquema);
      marcarRestauracionLista(this.opciones.rutas.base, preparada, {
        fecha: this.ahora().toISOString(),
        copiaCreada: cabecera.creada,
        archivo: path.basename(ruta),
      });
    } catch (error) {
      fs.rmSync(preparada, { force: true });
      throw error;
    } finally {
      clave.fill(0);
      this.ocupado = false;
    }
    this.restauracionLista = true;
    this.archivoElegido = null;
    this.registrar('Restauración lista; se reinicia la aplicación', { copia: path.basename(ruta), creada: cabecera.creada });
    this.opciones.reiniciar();
    return { reinicio: true };
  }

  /** Copia de los datos actuales antes de restaurar: cifrada si hay copias configuradas; si no, interna. */
  private async copiaPrevia(tipo: 'PREVIO_RESTAURACION' | 'PREVIO_ACTUALIZACION' = 'PREVIO_RESTAURACION'): Promise<void> {
    if (!this.comercio.configurado()) return;
    if (this.repositorio.config()) {
      await this.hacerCopia(tipo, true);
      return;
    }
    fs.mkdirSync(this.opciones.rutas.internas, { recursive: true });
    const destino = path.join(this.opciones.rutas.internas, `${NOMBRES_TIPO[tipo]}-${this.ahora().toISOString().replace(/[:.]/g, '-')}.db`);
    await this.db.backup(`${destino}.part`);
    fs.renameSync(`${destino}.part`, destino);
  }

  /**
   * Antes de instalar una actualización: copia de los datos actuales (cifrada si hay copias
   * configuradas). Si falla, la actualización no se instala.
   */
  async copiaAntesDeActualizar(): Promise<void> {
    if (this.ocupado) throw new ErrorDominio('RESPALDO_EN_CURSO', 'Se está haciendo una copia. Esperá unos segundos y volvé a intentar.');
    this.ocupado = true;
    try {
      await this.copiaPrevia('PREVIO_ACTUALIZACION');
    } finally {
      this.ocupado = false;
    }
  }
}

/** Después de aplicar una restauración, queda registrada para mostrarla en Ajustes. */
export function registrarRestauracion(db: Base, datos: DatosRestauracion): void {
  const sistema = new RepositorioSistema(db);
  db.transaction(() => {
    sistema.guardar(CLAVE_RESTAURACION, JSON.stringify(datos));
    // La instantánea se tomó con la app abierta; la copia ya se comprobó entera al restaurarla.
    sistema.guardar('cierre_limpio', '1');
  })();
}
