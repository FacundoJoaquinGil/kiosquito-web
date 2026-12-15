/**
 * Documentos firmados con Ed25519: licencias, pruebas y bajas.
 *
 *   KQ1.<payload JSON en base64url>.<firma en base64url>
 *
 * La firma cubre "KQ1." + payload. La app trae solo las claves públicas (por `kid`) y verifica
 * sin Internet. La clave privada vive solo en el servidor (variable de entorno CLAVE_PRIVADA).
 */
import { createHash, createPrivateKey, createPublicKey, sign, verify, type KeyObject } from 'crypto';

import type { Huella } from './huella.js';

export const PREFIJO = 'KQ1';

interface Base {
  v: 1;
  kid: string;
  id: string;
  huella: Huella;
  /** Momento de emisión según el reloj del servidor: la app lo usa como piso de la fecha. */
  emitido: string;
}

export interface DocumentoLicencia extends Base {
  tipo: 'LICENCIA';
  clase: 'NUEVA' | 'ADICIONAL';
  edicion: 'MVP' | 'PREMIUM';
  cliente: string;
  activada: string;
}

export interface DocumentoPrueba extends Base {
  tipo: 'PRUEBA';
  email: string;
  inicio: string;
  vence: string;
}

export interface DocumentoBaja extends Base {
  tipo: 'BAJA';
  motivo: string;
}

export type Documento = DocumentoLicencia | DocumentoPrueba | DocumentoBaja;
export type SinFirma<D extends Documento> = Omit<D, 'v' | 'kid'>;

const b64url = (buffer: Buffer) => buffer.toString('base64url');

export function idDeClave(publica: KeyObject): string {
  return createHash('sha256').update(publica.export({ format: 'der', type: 'spki' })).digest('hex').slice(0, 16);
}

export class Firmante {
  readonly kid: string;
  readonly publicaDer: string;
  private readonly privada: KeyObject;
  private readonly publica: KeyObject;

  /** @param pem clave privada Ed25519 en PEM (PKCS#8), o ese PEM en base64 (cabe en una variable de entorno). */
  constructor(pem: string) {
    const texto = pem.includes('BEGIN') ? pem : Buffer.from(pem, 'base64').toString('utf8');
    this.privada = createPrivateKey(texto);
    if (this.privada.asymmetricKeyType !== 'ed25519') throw new Error('CLAVE_PRIVADA tiene que ser Ed25519');
    this.publica = createPublicKey(this.privada);
    this.kid = idDeClave(this.publica);
    this.publicaDer = this.publica.export({ format: 'der', type: 'spki' }).toString('base64');
  }

  firmar<D extends Documento>(documento: SinFirma<D>): string {
    const completo = { v: 1, kid: this.kid, ...documento };
    const cuerpo = `${PREFIJO}.${b64url(Buffer.from(JSON.stringify(completo), 'utf8'))}`;
    return `${cuerpo}.${b64url(sign(null, Buffer.from(cuerpo, 'utf8'), this.privada))}`;
  }

  /** Devuelve el documento si lo firmó esta clave; si no, null. */
  leer(texto: string): Documento | null {
    const partes = texto.split('.');
    if (partes.length !== 3 || partes[0] !== PREFIJO) return null;
    const cuerpo = `${partes[0]}.${partes[1]}`;
    let valida = false;
    try {
      valida = verify(null, Buffer.from(cuerpo, 'utf8'), this.publica, Buffer.from(partes[2] ?? '', 'base64url'));
    } catch {
      return null;
    }
    if (!valida) return null;
    try {
      const documento = JSON.parse(Buffer.from(partes[1] ?? '', 'base64url').toString('utf8')) as Documento;
      return documento.v === 1 && documento.kid === this.kid ? documento : null;
    } catch {
      return null;
    }
  }
}
