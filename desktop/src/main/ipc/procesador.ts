/**
 * Procesamiento de cada invocación IPC, sin dependencias de Electron (se prueba aislado).
 *
 * Orden de controles, del más barato al más caro:
 *   1. El canal existe.
 *   2. El remitente es la ventana principal y su contenido viene del origen propio.
 *   3. La sesión tiene un rol habilitado para el canal.
 *   4. La entrada cumple el esquema Zod del contrato.
 *   5. No hay un bloqueo general (disco casi lleno, restauración en curso) para ese canal.
 * Recién entonces se llama al servicio. Todo error se devuelve como código; nada se filtra.
 */
import type { Canal } from '../../shared/canales';
import { CONTRATOS, type Contrato, type EntradaValidada, type MapaApi, type Rol } from '../../shared/contratos';
import { ErrorDominio, type Resultado } from '../../shared/errores';

export interface ContextoLlamada {
  rol: Rol | null;
}

export type Manejadores = {
  [C in Canal]: (
    entrada: EntradaValidada<C>,
    contexto: ContextoLlamada,
  ) => MapaApi[C]['salida'] | Promise<MapaApi[C]['salida']>;
};

export interface Remitente {
  /** Identificador del webContents que envió el mensaje. */
  id: number;
  /** URL del frame que envió el mensaje. */
  url: string | undefined;
}

export interface DependenciasProcesador {
  manejadores: Manejadores;
  remitenteValido: (remitente: Remitente) => boolean;
  rolActual: () => Rol | null;
  registrarError: (mensaje: string, datos?: unknown) => void;
  /** Rechaza el canal con un error si hay un bloqueo general (por ejemplo, disco casi lleno). */
  bloqueo?: (canal: Canal) => ErrorDominio | null;
  /** Antes de mirar los bloqueos: deja actualizar lo que estos usan (por ejemplo, el espacio libre). */
  antesDelBloqueo?: (canal: Canal) => Promise<void>;
}

const MENSAJE_INTERNO = 'Ocurrió un error inesperado. Probá de nuevo; si se repite, avisá al soporte.';

function fallo(codigo: ErrorDominio['codigo'], mensaje: string): Resultado<never> {
  return { ok: false, error: { codigo, mensaje } };
}

function esCanal(valor: string): valor is Canal {
  return Object.prototype.hasOwnProperty.call(CONTRATOS, valor);
}

export function crearProcesador(dependencias: DependenciasProcesador) {
  return async function procesar(canal: string, remitente: Remitente, entrada: unknown): Promise<Resultado<unknown>> {
    if (!esCanal(canal)) return fallo('CANAL_DESCONOCIDO', 'Operación desconocida.');

    if (!dependencias.remitenteValido(remitente)) {
      dependencias.registrarError('IPC rechazado: remitente inválido', { canal, url: remitente.url });
      return fallo('REMITENTE_INVALIDO', 'Operación no permitida.');
    }

    const contrato: Contrato = CONTRATOS[canal];
    const rol = dependencias.rolActual();
    if (contrato.acceso !== 'publico') {
      if (rol === null) return fallo('SIN_SESION', 'Iniciá sesión para continuar.');
      if (!contrato.acceso.includes(rol)) {
        return fallo('NO_AUTORIZADO', 'Tu usuario no tiene permiso para esta operación.');
      }
    }

    const validacion = contrato.entrada.safeParse(entrada);
    if (!validacion.success) return fallo('ENTRADA_INVALIDA', 'Los datos enviados no son válidos.');

    await dependencias.antesDelBloqueo?.(canal);
    const bloqueo = dependencias.bloqueo?.(canal);
    if (bloqueo) return fallo(bloqueo.codigo, bloqueo.message);

    try {
      const manejador = dependencias.manejadores[canal] as (e: unknown, c: ContextoLlamada) => unknown;
      const datos = await manejador(validacion.data, { rol });
      return { ok: true, datos };
    } catch (error) {
      if (error instanceof ErrorDominio) return fallo(error.codigo, error.message);
      // SQLite revierte la transacción entera si se queda sin disco: no quedó nada a medias.
      const codigo = (error as { code?: unknown } | null)?.code;
      if (codigo === 'SQLITE_FULL' || codigo === 'ENOSPC') {
        dependencias.registrarError(`Disco lleno en ${canal}`, error);
        return fallo('DISCO_LLENO', 'El disco se quedó sin espacio y la operación no se guardó. Liberá espacio y volvé a intentar.');
      }
      dependencias.registrarError(`Error no controlado en ${canal}`, error);
      return fallo('ERROR_INTERNO', MENSAJE_INTERNO);
    }
  };
}
