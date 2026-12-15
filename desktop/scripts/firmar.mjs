/**
 * Firma Ed25519 en el formato que verifica la app (src/main/platform/firmas.ts):
 *   KQ1.<payload base64url>.<firma base64url>
 * La usan el script de publicación de actualizaciones y la prueba de punta a punta.
 */
import { createHash, createPrivateKey, createPublicKey, sign } from 'node:crypto';

/** @param pem clave privada Ed25519 en PEM, o ese PEM en base64 (cabe en una variable de entorno). */
export function cargarClavePrivada(pem) {
  const texto = pem.includes('BEGIN') ? pem : Buffer.from(pem, 'base64').toString('utf8');
  const clave = createPrivateKey(texto);
  if (clave.asymmetricKeyType !== 'ed25519') throw new Error('La clave tiene que ser Ed25519');
  const publica = createPublicKey(clave).export({ format: 'der', type: 'spki' });
  return { clave, kid: createHash('sha256').update(publica).digest('hex').slice(0, 16), publica: publica.toString('base64') };
}

export function firmar(datos, { clave, kid }) {
  const cuerpo = `KQ1.${Buffer.from(JSON.stringify({ v: 1, kid, ...datos })).toString('base64url')}`;
  return `${cuerpo}.${sign(null, Buffer.from(cuerpo), clave).toString('base64url')}`;
}
