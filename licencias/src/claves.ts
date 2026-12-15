/**
 * Claves de licencia: "KQ-XXXXX-XXXXX-XXXXX-XXXXX" (20 símbolos de Crockford, 100 bits al azar).
 * El servidor guarda solo el SHA-256: con 100 bits al azar no hace falta un hash lento.
 */
import { createHash, randomInt } from 'crypto';

const ALFABETO = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

export function generarClave(): string {
  const grupos: string[] = [];
  for (let g = 0; g < 4; g++) {
    let grupo = '';
    for (let i = 0; i < 5; i++) grupo += ALFABETO[randomInt(ALFABETO.length)];
    grupos.push(grupo);
  }
  return `KQ-${grupos.join('-')}`;
}

/** Lo que escribe la persona, sin prefijo, guiones ni espacios; O→0, I/L→1. null si no tiene la forma. */
export function normalizarClave(texto: string): string | null {
  const limpia = texto
    .toUpperCase()
    .replace(/[\s-]/g, '')
    .replace(/^KQ/, '')
    .replace(/O/g, '0')
    .replace(/[IL]/g, '1');
  return limpia.length === 20 && [...limpia].every((c) => ALFABETO.includes(c)) ? limpia : null;
}

export function hashDeClave(normalizada: string): string {
  return createHash('sha256').update(`kiosquito-licencia:${normalizada}`).digest('hex');
}
