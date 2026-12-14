/**
 * Hash de contraseñas y códigos de recuperación con scrypt (incluido en Node, sin
 * dependencias nativas: funciona igual en Electron 22 y en el moderno).
 *
 * Parámetros: N = 2^15, r = 8, p = 1 → 32 MiB de memoria por cálculo; ~0,1–0,3 s en
 * una PC modesta. Se ejecuta en el pool de hilos de libuv, sin bloquear la ventana.
 * Formato guardado: scrypt$<logN>$<r>$<p>$<sal base64>$<hash base64>, para poder subir
 * el costo en el futuro sin invalidar los hashes existentes.
 */
import { randomBytes, randomInt, scrypt, timingSafeEqual } from 'crypto';

const LOG_N = 15;
const R = 8;
const P = 1;
const LARGO_CLAVE = 32;
const LARGO_SAL = 16;

function derivar(secreto: string, sal: Buffer, logN: number, r: number, p: number): Promise<Buffer> {
  const N = 2 ** logN;
  return new Promise((resolver, rechazar) => {
    scrypt(secreto.normalize('NFC'), sal, LARGO_CLAVE, { N, r, p, maxmem: 256 * N * r }, (error, clave) =>
      error ? rechazar(error) : resolver(clave),
    );
  });
}

export async function crearHash(secreto: string): Promise<string> {
  const sal = randomBytes(LARGO_SAL);
  const clave = await derivar(secreto, sal, LOG_N, R, P);
  return ['scrypt', LOG_N, R, P, sal.toString('base64'), clave.toString('base64')].join('$');
}

/** Compara en tiempo constante. Un hash con formato desconocido nunca coincide. */
export async function verificarHash(secreto: string, guardado: string): Promise<boolean> {
  const partes = guardado.split('$');
  if (partes.length !== 6 || partes[0] !== 'scrypt') return false;
  const [logN, r, p] = partes.slice(1, 4).map(Number) as [number, number, number];
  if (![logN, r, p].every(Number.isInteger) || logN < 10 || logN > 20 || r < 1 || r > 32 || p < 1 || p > 4) return false;
  const sal = Buffer.from(partes[4] ?? '', 'base64');
  const esperado = Buffer.from(partes[5] ?? '', 'base64');
  if (sal.length === 0 || esperado.length !== LARGO_CLAVE) return false;
  const obtenido = await derivar(secreto, sal, logN, r, p);
  return timingSafeEqual(obtenido, esperado);
}

/* ------------------------------------------------------------------ */
/* Código de recuperación                                              */
/* ------------------------------------------------------------------ */

/** Base32 de Crockford: sin I, L, O ni U, para que no se confundan al copiarlo a mano. */
const ALFABETO = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const GRUPOS = 5;
const POR_GRUPO = 4;

/** 20 caracteres (100 bits) en grupos: "7KQ2-M9XD-…". */
export function generarCodigoRecuperacion(): string {
  const grupos: string[] = [];
  for (let g = 0; g < GRUPOS; g++) {
    let grupo = '';
    for (let i = 0; i < POR_GRUPO; i++) grupo += ALFABETO[randomInt(ALFABETO.length)];
    grupos.push(grupo);
  }
  return grupos.join('-');
}

/** Normaliza lo que escribe la persona: ignora guiones, espacios y minúsculas; O→0, I/L→1. */
export function normalizarCodigo(codigo: string): string {
  return codigo
    .toUpperCase()
    .replace(/[\s-]/g, '')
    .replace(/O/g, '0')
    .replace(/[IL]/g, '1');
}
