/**
 * Llavero de las copias de seguridad.
 *
 * Cifrado de sobre con clave pública (X25519):
 *   - Al configurar se genera un par de claves. La pública queda en la base y alcanza para
 *     CREAR copias (también las automáticas, sin pedir nada a nadie).
 *   - La privada, la única que permite ABRIR copias, nunca se guarda legible: se guarda dos
 *     veces envuelta con AES-256-GCM, una bajo una clave derivada de la contraseña de las
 *     copias (scrypt) y otra bajo una derivada de la clave de recuperación (HKDF-SHA-256).
 *   - Cada copia lleva el llavero en su cabecera, así se abre en otra PC y sin Internet con
 *     cualquiera de las dos credenciales.
 *
 * Así la PC no guarda nada que permita descifrar las copias: quien se lleve un pendrive con
 * copias necesita la contraseña o la clave de recuperación, aunque también tenga la PC.
 */
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  hkdfSync,
  randomBytes,
  randomInt,
  scrypt,
  type KeyObject,
} from 'crypto';

import { normalizarCodigo } from '../acceso/claves';

/* ------------------------------------------------------------------ */
/* Clave de recuperación de las copias                                 */
/* ------------------------------------------------------------------ */

/** Base32 de Crockford, igual que el código del propietario (sin I, L, O ni U). */
const ALFABETO = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
/** 26 símbolos al azar = 130 bits, más 2 de control para detectar errores al copiarla. */
const LARGO_CUERPO = 26;
const LARGO_TOTAL = LARGO_CUERPO + 2;

function control(cuerpo: string): string {
  const hash = createHash('sha256').update(`kiosquito-clave:${cuerpo}`).digest();
  return (ALFABETO[hash[0]! % 32] ?? '0') + (ALFABETO[hash[1]! % 32] ?? '0');
}

/** "7KQ2-M9XD-…" en 7 grupos de 4: se distingue a simple vista del código del propietario (5 grupos). */
export function generarClaveRecuperacion(): string {
  let cuerpo = '';
  for (let i = 0; i < LARGO_CUERPO; i++) cuerpo += ALFABETO[randomInt(ALFABETO.length)];
  const completa = cuerpo + control(cuerpo);
  return completa.match(/.{4}/g)!.join('-');
}

/**
 * Devuelve la clave sin guiones ni espacios si tiene la forma y el control correctos;
 * si no, null (puede ser una contraseña, o la clave mal copiada).
 */
export function normalizarClaveRecuperacion(texto: string): string | null {
  const limpia = normalizarCodigo(texto);
  if (limpia.length !== LARGO_TOTAL || ![...limpia].every((c) => ALFABETO.includes(c))) return null;
  const cuerpo = limpia.slice(0, LARGO_CUERPO);
  return control(cuerpo) === limpia.slice(LARGO_CUERPO) ? limpia : null;
}

/* ------------------------------------------------------------------ */
/* Derivación de claves                                                */
/* ------------------------------------------------------------------ */

/**
 * scrypt N = 2^16, r = 8: 64 MiB y ~0,3–1 s por intento en una PC modesta. Más caro que el
 * ingreso al programa porque una copia robada se puede atacar sin límite de intentos.
 */
const SCRYPT = { logN: 16, r: 8, p: 1 } as const;
const INFO_RECUPERACION = 'kiosquito-copias-recuperacion-v1';
const AAD_ENVOLTURA = 'kiosquito-copias-llave-v1';

export interface EnvolturaContrasena {
  kdf: 'scrypt';
  logN: number;
  r: number;
  p: number;
  sal: string;
  nonce: string;
  cifrado: string;
}

export interface EnvolturaRecuperacion {
  kdf: 'hkdf-sha256';
  sal: string;
  nonce: string;
  cifrado: string;
}

/** Parte pública del llavero: va en la base y en la cabecera de cada copia. */
export interface Llavero {
  /** Clave pública X25519 (DER SPKI, base64). */
  publica: string;
  contrasena: EnvolturaContrasena;
  recuperacion: EnvolturaRecuperacion;
}

function derivarDeContrasena(contrasena: string, sal: Buffer, logN: number, r: number, p: number): Promise<Buffer> {
  const N = 2 ** logN;
  return new Promise((resolver, rechazar) => {
    scrypt(contrasena.normalize('NFC'), sal, 32, { N, r, p, maxmem: 256 * N * r }, (error, clave) =>
      error ? rechazar(error) : resolver(clave),
    );
  });
}

function derivarDeRecuperacion(clave: string, sal: Buffer): Buffer {
  return Buffer.from(hkdfSync('sha256', Buffer.from(clave, 'utf8'), sal, INFO_RECUPERACION, 32));
}

function envolver(kek: Buffer, privada: Buffer, publica: Buffer): { nonce: Buffer; cifrado: Buffer } {
  const nonce = randomBytes(12);
  const cifrador = createCipheriv('aes-256-gcm', kek, nonce);
  cifrador.setAAD(Buffer.concat([Buffer.from(AAD_ENVOLTURA), publica]));
  const cifrado = Buffer.concat([cifrador.update(privada), cifrador.final(), cifrador.getAuthTag()]);
  return { nonce, cifrado };
}

/** Devuelve la privada o null si la clave no corresponde (la etiqueta GCM no verifica). */
function desenvolver(kek: Buffer, nonce: Buffer, cifrado: Buffer, publica: Buffer): Buffer | null {
  if (nonce.length !== 12 || cifrado.length <= 16) return null;
  try {
    const descifrador = createDecipheriv('aes-256-gcm', kek, nonce);
    descifrador.setAAD(Buffer.concat([Buffer.from(AAD_ENVOLTURA), publica]));
    descifrador.setAuthTag(cifrado.subarray(cifrado.length - 16));
    return Buffer.concat([descifrador.update(cifrado.subarray(0, cifrado.length - 16)), descifrador.final()]);
  } catch {
    return null;
  }
}

const b64 = (buffer: Buffer) => buffer.toString('base64');
const deB64 = (texto: string) => Buffer.from(texto, 'base64');

async function envolturaContrasena(contrasena: string, privada: Buffer, publica: Buffer): Promise<EnvolturaContrasena> {
  const sal = randomBytes(16);
  const kek = await derivarDeContrasena(contrasena, sal, SCRYPT.logN, SCRYPT.r, SCRYPT.p);
  const { nonce, cifrado } = envolver(kek, privada, publica);
  kek.fill(0);
  return { kdf: 'scrypt', ...SCRYPT, sal: b64(sal), nonce: b64(nonce), cifrado: b64(cifrado) };
}

function envolturaRecuperacion(clave: string, privada: Buffer, publica: Buffer): EnvolturaRecuperacion {
  const sal = randomBytes(16);
  const kek = derivarDeRecuperacion(clave, sal);
  const { nonce, cifrado } = envolver(kek, privada, publica);
  kek.fill(0);
  return { kdf: 'hkdf-sha256', sal: b64(sal), nonce: b64(nonce), cifrado: b64(cifrado) };
}

/** Crea el llavero. Devuelve también la clave de recuperación, que se muestra una sola vez. */
export async function crearLlavero(contrasena: string): Promise<{ llavero: Llavero; claveRecuperacion: string }> {
  const par = generateKeyPairSync('x25519');
  const publica = par.publicKey.export({ format: 'der', type: 'spki' });
  const privada = par.privateKey.export({ format: 'der', type: 'pkcs8' });
  const claveRecuperacion = generarClaveRecuperacion();
  try {
    const llavero: Llavero = {
      publica: b64(publica),
      contrasena: await envolturaContrasena(contrasena, privada, publica),
      recuperacion: envolturaRecuperacion(normalizarClaveRecuperacion(claveRecuperacion)!, privada, publica),
    };
    return { llavero, claveRecuperacion };
  } finally {
    privada.fill(0);
  }
}

/** Huella corta de la clave pública, para saber si dos copias comparten llavero. */
export function huellaLlavero(llavero: Pick<Llavero, 'publica'>): string {
  return createHash('sha256').update(deB64(llavero.publica)).digest('hex').slice(0, 16);
}

export function clavePublica(llavero: Pick<Llavero, 'publica'>): KeyObject {
  return createPublicKey({ key: deB64(llavero.publica), format: 'der', type: 'spki' });
}

/**
 * Abre el llavero con lo que escribió la persona: si tiene forma de clave de recuperación,
 * se prueba primero como clave; si no coincide, como contraseña. Devuelve la privada en
 * memoria (DER PKCS#8) o null si no corresponde. Quien la usa debe borrarla con fill(0).
 */
export async function abrirLlavero(llavero: Llavero, credencial: string): Promise<Buffer | null> {
  const publica = deB64(llavero.publica);
  const clave = normalizarClaveRecuperacion(credencial);
  if (clave !== null) {
    const r = llavero.recuperacion;
    const kek = derivarDeRecuperacion(clave, deB64(r.sal));
    const privada = desenvolver(kek, deB64(r.nonce), deB64(r.cifrado), publica);
    kek.fill(0);
    if (privada && correspondeA(privada, publica)) return privada;
  }
  const c = llavero.contrasena;
  if (credencial.length === 0 || credencial.length > 200) return null;
  if (!Number.isInteger(c.logN) || c.logN < 14 || c.logN > 20 || c.r < 1 || c.r > 32 || c.p < 1 || c.p > 4) return null;
  const kek = await derivarDeContrasena(credencial, deB64(c.sal), c.logN, c.r, c.p);
  const privada = desenvolver(kek, deB64(c.nonce), deB64(c.cifrado), publica);
  kek.fill(0);
  return privada && correspondeA(privada, publica) ? privada : null;
}

function correspondeA(privada: Buffer, publica: Buffer): boolean {
  try {
    const derivada = createPublicKey(createPrivateKey({ key: privada, format: 'der', type: 'pkcs8' }));
    return derivada.export({ format: 'der', type: 'spki' }).equals(publica);
  } catch {
    return false;
  }
}

/** Mismo par de claves, contraseña nueva (la clave de recuperación sigue igual). */
export async function cambiarContrasenaLlavero(llavero: Llavero, privada: Buffer, nueva: string): Promise<Llavero> {
  return { ...llavero, contrasena: await envolturaContrasena(nueva, privada, deB64(llavero.publica)) };
}

/** Mismo par de claves, clave de recuperación nueva (la anterior deja de abrir copias NUEVAS). */
export function renovarRecuperacionLlavero(llavero: Llavero, privada: Buffer): { llavero: Llavero; claveRecuperacion: string } {
  const claveRecuperacion = generarClaveRecuperacion();
  const recuperacion = envolturaRecuperacion(normalizarClaveRecuperacion(claveRecuperacion)!, privada, deB64(llavero.publica));
  return { llavero: { ...llavero, recuperacion }, claveRecuperacion };
}
