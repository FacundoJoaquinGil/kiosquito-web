/**
 * Verificación sin Internet de los documentos que firma el servidor de licencias:
 *   KQ1.<payload JSON en base64url>.<firma Ed25519 en base64url>
 * La app trae solo claves públicas. Un documento alterado, de otra clave o con otra forma se
 * ignora (devuelve null), como si no hubiera licencia.
 */
import { createPublicKey, verify, type KeyObject } from 'crypto';

import { z } from 'zod';

export interface ClavePublica {
  kid: string;
  /** DER SPKI en base64. */
  publica: string;
}

const huella = z.object({ placa: z.string().nullable(), cpu: z.string().nullable(), disco: z.string().nullable() });
const base = { v: z.literal(1), kid: z.string(), id: z.string(), huella, emitido: z.iso.datetime() };

const esquema = z.discriminatedUnion('tipo', [
  z.object({
    ...base,
    tipo: z.literal('LICENCIA'),
    clase: z.enum(['NUEVA', 'ADICIONAL']),
    edicion: z.enum(['MVP', 'PREMIUM']),
    cliente: z.string(),
    activada: z.iso.datetime(),
  }),
  z.object({ ...base, tipo: z.literal('PRUEBA'), email: z.string(), inicio: z.iso.datetime(), vence: z.iso.datetime() }),
  z.object({ ...base, tipo: z.literal('BAJA'), motivo: z.string() }),
]);

export type DocumentoFirmado = z.infer<typeof esquema>;
export type HuellaPc = z.infer<typeof huella>;

export class Verificador {
  private readonly claves = new Map<string, KeyObject>();

  constructor(claves: readonly ClavePublica[]) {
    for (const clave of claves) {
      this.claves.set(clave.kid, createPublicKey({ key: Buffer.from(clave.publica, 'base64'), format: 'der', type: 'spki' }));
    }
  }

  get hayClaves(): boolean {
    return this.claves.size > 0;
  }

  leer(texto: string | null | undefined): DocumentoFirmado | null {
    if (!texto) return null;
    const partes = texto.split('.');
    if (partes.length !== 3 || partes[0] !== 'KQ1') return null;
    let datos: unknown;
    try {
      datos = JSON.parse(Buffer.from(partes[1] ?? '', 'base64url').toString('utf8'));
    } catch {
      return null;
    }
    const validacion = esquema.safeParse(datos);
    if (!validacion.success) return null;
    const clave = this.claves.get(validacion.data.kid);
    if (!clave) return null;
    try {
      const cuerpo = Buffer.from(`${partes[0]}.${partes[1]}`, 'utf8');
      return verify(null, cuerpo, clave, Buffer.from(partes[2] ?? '', 'base64url')) ? validacion.data : null;
    } catch {
      return null;
    }
  }
}

/** Misma regla que el servidor: misma PC si coinciden al menos 2 de los 3 componentes. */
export function esMismaPc(a: HuellaPc, b: HuellaPc): boolean {
  return (['placa', 'cpu', 'disco'] as const).filter((k) => a[k] !== null && a[k] === b[k]).length >= 2;
}

/** Lee la variable de compilación "kid:base64,kid:base64". */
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

/**
 * Clave pública de DESARROLLO. La privada está en tests/fijas y solo sirve en la app sin
 * empaquetar (pruebas y desarrollo); los instaladores nunca confían en esta clave.
 */
export const CLAVE_DESARROLLO: ClavePublica = {
  kid: 'dc39ac1cdce8e8e8',
  publica: 'MCowBQYDK2VwAyEA0ntiOx3cqoUcNKCwQ8VVQ+5FDjxArlMC4tRVQzln0ko=',
};
