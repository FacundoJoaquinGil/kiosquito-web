/**
 * Protocolo app://kiosquito para servir la interfaz desde el disco local.
 *
 * Se usa en lugar de file:// para tener un origen propio y estable, aplicar la
 * política de contenido y validar el remitente de cada mensaje IPC.
 * Electron 25+ usa protocol.handle; Electron 22 (instalador clásico) usa registerBufferProtocol.
 */
import fs from 'fs';
import { protocol } from 'electron';

import { ESQUEMA, POLITICA_CONTENIDO, resolverArchivo, tipoMime } from './seguridad';

/** Debe llamarse antes de que la aplicación esté lista. */
export function registrarEsquemaPrivilegiado(): void {
  protocol.registerSchemesAsPrivileged([
    { scheme: ESQUEMA, privileges: { standard: true, secure: true, supportFetchAPI: true } },
  ]);
}

const CABECERAS_BASE = {
  'Content-Security-Policy': POLITICA_CONTENIDO,
  'X-Content-Type-Options': 'nosniff',
  'Cache-Control': 'no-store',
};

interface RespuestaBuffer {
  statusCode?: number;
  mimeType?: string;
  headers?: Record<string, string>;
  data?: Buffer;
}

/** API de Electron 22 que ya no figura en los tipos de la versión actual. */
interface ProtocoloClasico {
  registerBufferProtocol(
    esquema: string,
    manejador: (pedido: { url: string }, responder: (respuesta: RespuestaBuffer) => void) => void,
  ): boolean;
}

export function registrarProtocolo(raizRenderer: string): void {
  if (typeof protocol.handle === 'function') {
    // Esta rama solo corre en Electron 25+ (Node 18+), donde Response existe.
    // En Electron 22 protocol.handle no está definido y se usa la rama de abajo.
    /* eslint-disable n/no-unsupported-features/node-builtins */
    protocol.handle(ESQUEMA, async (pedido) => {
      const archivo = resolverArchivo(raizRenderer, pedido.url);
      if (!archivo) return new Response('No encontrado', { status: 404 });
      try {
        const contenido = await fs.promises.readFile(archivo);
        return new Response(contenido, {
          headers: { ...CABECERAS_BASE, 'Content-Type': tipoMime(archivo) },
        });
      } catch {
        return new Response('No encontrado', { status: 404 });
      }
    });
    /* eslint-enable n/no-unsupported-features/node-builtins */
    return;
  }

  (protocol as unknown as ProtocoloClasico).registerBufferProtocol(ESQUEMA, (pedido, responder) => {
    const archivo = resolverArchivo(raizRenderer, pedido.url);
    if (!archivo) {
      responder({ statusCode: 404 });
      return;
    }
    fs.readFile(archivo, (error, contenido) => {
      if (error) {
        responder({ statusCode: 404 });
        return;
      }
      responder({ mimeType: tipoMime(archivo).split(';')[0] ?? 'text/plain', headers: CABECERAS_BASE, data: contenido });
    });
  });
}
