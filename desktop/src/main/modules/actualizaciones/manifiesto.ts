/**
 * Manifiesto de una actualización, firmado con Ed25519 por el script de publicación
 * (scripts/publicar-actualizacion.mjs). Hay uno por variante y arquitectura:
 *   <url>/moderno-x64.json, <url>/clasico-x64.json, <url>/clasico-ia32.json
 * La clave de actualizaciones es distinta de la de licencias: el servidor de licencias está en
 * línea, la de actualizaciones no tiene por qué estarlo.
 */
import { z } from 'zod';

import type { ClavePublica } from '../../platform/firmas';

export const esquemaManifiesto = z.object({
  v: z.literal(1),
  kid: z.string(),
  tipo: z.literal('ACTUALIZACION'),
  version: z.string().regex(/^\d+\.\d+\.\d+$/),
  variante: z.enum(['moderno', 'clasico']),
  arch: z.enum(['x64', 'ia32']),
  /** Solo el nombre: se descarga de la misma carpeta que el manifiesto. */
  archivo: z.string().regex(/^Kiosquito-[0-9A-Za-z.-]+\.exe$/),
  tamano: z.number().int().positive().max(1024 * 1024 * 1024),
  /** SHA-512 del instalador, en base64. */
  sha512: z.string().regex(/^[A-Za-z0-9+/]{86}==$/),
  notas: z.string().max(4000),
  publicada: z.iso.datetime(),
});

export type Manifiesto = z.infer<typeof esquemaManifiesto>;

/** 1 si a es más nueva que b, -1 si es más vieja, 0 si son iguales. Solo números: 0.10.0 > 0.9.0. */
export function compararVersiones(a: string, b: string): number {
  const pa = a.split(/[.-]/).slice(0, 3).map(Number);
  const pb = b.split(/[.-]/).slice(0, 3).map(Number);
  for (let i = 0; i < 3; i++) {
    const x = pa[i] ?? 0;
    const y = pb[i] ?? 0;
    if (x !== y) return x > y ? 1 : -1;
  }
  return 0;
}

/**
 * Clave pública de DESARROLLO para actualizaciones. La privada está en tests/fijas y solo sirve
 * en la app sin empaquetar; los instaladores confían únicamente en la clave inyectada al compilar.
 */
export const CLAVE_DESARROLLO_ACTUALIZACIONES: ClavePublica = {
  kid: '11e88e97d7d7cf28',
  publica: 'MCowBQYDK2VwAyEATOCTO3OPKJhwv0An+/LWUSlAzvxQZy0jCkwCExyPJuA=',
};
