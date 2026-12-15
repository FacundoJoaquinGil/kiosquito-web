/** Hash de contraseñas del panel con scrypt (mismo formato que la app de escritorio). */
import { randomBytes, scrypt, timingSafeEqual } from 'crypto';

function derivar(secreto: string, sal: Buffer, logN: number, r: number, p: number): Promise<Buffer> {
  const N = 2 ** logN;
  return new Promise((resolver, rechazar) =>
    scrypt(secreto.normalize('NFC'), sal, 32, { N, r, p, maxmem: 256 * N * r }, (e, c) => (e ? rechazar(e) : resolver(c))),
  );
}

export async function crearHash(secreto: string): Promise<string> {
  const sal = randomBytes(16);
  return ['scrypt', 16, 8, 1, sal.toString('base64'), (await derivar(secreto, sal, 16, 8, 1)).toString('base64')].join('$');
}

export async function verificarHash(secreto: string, guardado: string): Promise<boolean> {
  const partes = guardado.split('$');
  if (partes.length !== 6 || partes[0] !== 'scrypt') return false;
  const [logN, r, p] = partes.slice(1, 4).map(Number) as [number, number, number];
  const esperado = Buffer.from(partes[5] ?? '', 'base64');
  if (![logN, r, p].every(Number.isInteger) || logN < 14 || logN > 20 || esperado.length !== 32) return false;
  return timingSafeEqual(await derivar(secreto, Buffer.from(partes[4] ?? '', 'base64'), logN, r, p), esperado);
}
