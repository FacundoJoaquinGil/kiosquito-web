/**
 * Lectura de documentos firmados con Ed25519, en el formato que usan el servidor de licencias y
 * el script de publicación de actualizaciones:
 *   KQ1.<payload JSON en base64url>.<firma Ed25519 en base64url>
 * La firma cubre "KQ1." + payload. Cada documento lleva el id (`kid`) de la clave que lo firmó.
 */
import { createPublicKey, verify, type KeyObject } from 'crypto';

export interface ClavePublica {
  kid: string;
  /** DER SPKI en base64. */
  publica: string;
}

/** Lee "kid:base64,kid:base64" (variables de compilación). */
export function clavesDesdeTexto(texto: string): ClavePublica[] {
  return texto
    .split(',')
    .map((parte) => parte.trim())
    .filter((parte) => parte !== '')
    .map((parte) => {
      const [kid, publica] = parte.split(':');
      return { kid: kid ?? '', publica: publica ?? '' };
    });
}

export class ClavesPublicas {
  private readonly claves = new Map<string, KeyObject>();

  constructor(claves: readonly ClavePublica[]) {
    for (const clave of claves) {
      this.claves.set(clave.kid, createPublicKey({ key: Buffer.from(clave.publica, 'base64'), format: 'der', type: 'spki' }));
    }
  }

  get hayClaves(): boolean {
    return this.claves.size > 0;
  }

  /** El payload si la firma es válida y de una clave conocida; si no, null. */
  leer(texto: string | null | undefined): unknown {
    if (!texto) return null;
    const partes = texto.split('.');
    if (partes.length !== 3 || partes[0] !== 'KQ1') return null;
    let datos: { kid?: unknown } | null;
    try {
      datos = JSON.parse(Buffer.from(partes[1] ?? '', 'base64url').toString('utf8')) as { kid?: unknown } | null;
    } catch {
      return null;
    }
    const clave = typeof datos?.kid === 'string' ? this.claves.get(datos.kid) : undefined;
    if (!clave) return null;
    try {
      const cuerpo = Buffer.from(`${partes[0]}.${partes[1]}`, 'utf8');
      return verify(null, cuerpo, clave, Buffer.from(partes[2] ?? '', 'base64url')) ? datos : null;
    } catch {
      return null;
    }
  }
}
