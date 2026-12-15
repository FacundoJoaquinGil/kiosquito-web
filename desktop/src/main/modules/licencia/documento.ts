/**
 * Verificación sin Internet de los documentos que firma el servidor de licencias:
 *   KQ1.<payload JSON en base64url>.<firma Ed25519 en base64url>
 * La app trae solo claves públicas. Un documento alterado, de otra clave o con otra forma se
 * ignora (devuelve null), como si no hubiera licencia.
 */
import { z } from 'zod';

import { ClavesPublicas, clavesDesdeTexto, type ClavePublica } from '../../platform/firmas';

export { clavesDesdeTexto, type ClavePublica };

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
  private readonly claves: ClavesPublicas;

  constructor(claves: readonly ClavePublica[]) {
    this.claves = new ClavesPublicas(claves);
  }

  get hayClaves(): boolean {
    return this.claves.hayClaves;
  }

  leer(texto: string | null | undefined): DocumentoFirmado | null {
    const validacion = esquema.safeParse(this.claves.leer(texto));
    return validacion.success ? validacion.data : null;
  }
}

/** Misma regla que el servidor: misma PC si coinciden al menos 2 de los 3 componentes. */
export function esMismaPc(a: HuellaPc, b: HuellaPc): boolean {
  return (['placa', 'cpu', 'disco'] as const).filter((k) => a[k] !== null && a[k] === b[k]).length >= 2;
}

/**
 * Clave pública de DESARROLLO. La privada está en tests/fijas y solo sirve en la app sin
 * empaquetar (pruebas y desarrollo); los instaladores nunca confían en esta clave.
 */
export const CLAVE_DESARROLLO: ClavePublica = {
  kid: 'dc39ac1cdce8e8e8',
  publica: 'MCowBQYDK2VwAyEA0ntiOx3cqoUcNKCwQ8VVQ+5FDjxArlMC4tRVQzln0ko=',
};
