/**
 * Módulo sistema: arranque, detección de cierres inesperados e información de diagnóstico.
 * No importa Electron: recibe todo lo que necesita por el constructor.
 */
import type { InfoSistema } from '../../../shared/contratos';
import { ErrorDominio } from '../../../shared/errores';
import { type Base, comprobarIntegridad } from '../../db/conexion';
import { versionEsquema } from '../../db/migrador';
import type { Variante } from '../../platform/runtime';
import { RepositorioSistema } from './repositorio';

const CLAVE_CIERRE_LIMPIO = 'cierre_limpio';
const CLAVE_ULTIMO_ARRANQUE = 'ultimo_arranque';

export interface DatosEntorno {
  version: string;
  variante: Variante;
  rutaBase: string;
  plataforma: InfoSistema['plataforma'];
  versiones: Omit<InfoSistema['versiones'], 'sqlite'>;
  /** Momento (ms) en que arrancó el proceso, para medir el tiempo de inicio. */
  inicioProceso: number;
}

export interface ResultadoArranque {
  cierreAnteriorLimpio: boolean;
  /** No se pudo escribir la marca de inicio porque el disco está lleno. */
  sinEspacio?: boolean;
}

function esDiscoLleno(error: unknown): boolean {
  const codigo = (error as { code?: unknown } | null)?.code;
  return codigo === 'SQLITE_FULL' || codigo === 'ENOSPC';
}

export class ServicioSistema {
  private readonly repositorio: RepositorioSistema;
  private cierreAnteriorLimpio = true;
  private arranqueMs = 0;

  constructor(
    private readonly db: Base,
    private readonly entorno: DatosEntorno,
  ) {
    this.repositorio = new RepositorioSistema(db);
  }

  /**
   * Se llama una vez por inicio, con la base ya migrada.
   * Si la sesión anterior no cerró bien (corte de luz, cierre forzado), verifica la integridad.
   * SQLite ya revirtió cualquier transacción incompleta al abrir la base; esta comprobación
   * detecta daños del archivo, que no se pueden reparar automáticamente.
   */
  registrarArranque(): ResultadoArranque {
    this.cierreAnteriorLimpio = this.repositorio.obtener(CLAVE_CIERRE_LIMPIO) !== '0';

    if (!this.cierreAnteriorLimpio) {
      const resultado = comprobarIntegridad(this.db);
      if (resultado !== 'ok') {
        throw new ErrorDominio(
          'BASE_DANADA',
          'Los datos de Kiosquito están dañados. No se modificó nada. Contactá al soporte para restaurar una copia de seguridad.',
        );
      }
    }

    try {
      this.db.transaction(() => {
        this.repositorio.guardar(CLAVE_CIERRE_LIMPIO, '0');
        this.repositorio.guardar(CLAVE_ULTIMO_ARRANQUE, new Date().toISOString());
      })();
    } catch (error) {
      // Con el disco lleno la marca no se puede escribir, pero eso no impide abrir: el resto de la
      // app ya rechaza lo que escribe y deja consultar (etapa 11). Sin la marca, un corte posterior
      // no dispara la verificación de integridad del próximo inicio; SQLite igual revierte lo incompleto.
      if (!esDiscoLleno(error)) throw error;
      return { cierreAnteriorLimpio: this.cierreAnteriorLimpio, sinEspacio: true };
    }

    return { cierreAnteriorLimpio: this.cierreAnteriorLimpio };
  }

  /** Marca que la interfaz ya está visible, para medir el tiempo de inicio. */
  registrarVentanaLista(ahora: number): void {
    this.arranqueMs = ahora - this.entorno.inicioProceso;
  }

  /** Se llama al salir normalmente. Vacía el WAL para dejar la base en un solo archivo. */
  marcarCierreLimpio(): void {
    try {
      this.repositorio.guardar(CLAVE_CIERRE_LIMPIO, '1');
    } catch (error) {
      // Disco lleno: sin la marca, el próximo inicio verifica la integridad (más lento, no peor).
      if (!esDiscoLleno(error)) throw error;
    }
    this.db.pragma('wal_checkpoint(TRUNCATE)');
  }

  info(): InfoSistema {
    const sqlite = this.db.prepare<[], { v: string }>('SELECT sqlite_version() AS v').get()?.v ?? '';
    return {
      version: this.entorno.version,
      variante: this.entorno.variante,
      versiones: { ...this.entorno.versiones, sqlite },
      plataforma: this.entorno.plataforma,
      base: {
        versionEsquema: versionEsquema(this.db),
        cierreAnteriorLimpio: this.cierreAnteriorLimpio,
        ruta: this.entorno.rutaBase,
      },
      arranqueMs: this.arranqueMs,
    };
  }
}
