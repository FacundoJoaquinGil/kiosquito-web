/**
 * Formato de archivo de las copias de seguridad (.kqb).
 *
 *   MAGIA (16 bytes) | largo de la cabecera (u32) | cabecera JSON | bloque 0 | bloque 1 | …
 *   bloque = largo del cifrado (u32) | cifrado | etiqueta GCM (16 bytes)
 *
 * - La clave del contenido sale de un intercambio X25519 entre una clave efímera (una por
 *   copia, su parte pública va en la cabecera) y la clave pública del comercio.
 * - Cada bloque de 1 MiB se cifra con AES-256-GCM. Se autentican la cabecera completa, el
 *   número de bloque y la marca de último bloque: una copia truncada, con bloques reordenados
 *   o con la cabecera cambiada no se puede abrir.
 * - Se escribe en "<nombre>.part", se fuerza al disco, se relee y se descifra entera para
 *   comprobarla, y recién entonces se renombra. Nunca hay un archivo sin cifrar en el camino.
 */
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createPrivateKey,
  diffieHellman,
  generateKeyPairSync,
  hkdfSync,
  type Hash,
  type KeyObject,
} from 'crypto';
import fs from 'fs';
import { z } from 'zod';

import { ErrorDominio } from '../../../shared/errores';
import { clavePublica, type Llavero } from './llavero';

export const EXTENSION = '.kqb';
const MAGIA = Buffer.from('KIOSQUITO-COPIA\n', 'ascii');
const MAXIMO_CABECERA = 64 * 1024;
export const TAMANO_BLOQUE = 1024 * 1024;
const ETIQUETA = 16;
const INFO_CONTENIDO = 'kiosquito-copias-contenido-v1';

const envolturaContrasena = z.object({
  kdf: z.literal('scrypt'),
  logN: z.number().int(),
  r: z.number().int(),
  p: z.number().int(),
  sal: z.string(),
  nonce: z.string(),
  cifrado: z.string(),
});
const envolturaRecuperacion = z.object({ kdf: z.literal('hkdf-sha256'), sal: z.string(), nonce: z.string(), cifrado: z.string() });

const esquemaCabecera = z.object({
  formato: z.literal('kiosquito-copia'),
  version: z.literal(1),
  creada: z.string(),
  tipo: z.enum(['MANUAL', 'AUTOMATICO', 'PREVIO_RESTAURACION', 'PREVIO_ACTUALIZACION']),
  comercio: z.string().nullable(),
  versionApp: z.string(),
  versionEsquema: z.number().int().min(1),
  llavero: z.object({ publica: z.string(), contrasena: envolturaContrasena, recuperacion: envolturaRecuperacion }),
  efimera: z.string(),
  tamano: z.number().int().min(0),
  bloques: z.number().int().min(1),
  tamanoBloque: z.literal(TAMANO_BLOQUE),
});

export type Cabecera = z.infer<typeof esquemaCabecera>;
export type MetadatosCopia = Pick<Cabecera, 'creada' | 'tipo' | 'comercio' | 'versionApp' | 'versionEsquema'>;

const invalida = () =>
  new ErrorDominio('COPIA_INVALIDA', 'El archivo no es una copia de Kiosquito o está dañado. Probá con otra copia.');

function claveDeContenido(compartida: Buffer, efimera: Buffer, publica: Buffer): Buffer {
  return Buffer.from(hkdfSync('sha256', compartida, Buffer.concat([efimera, publica]), INFO_CONTENIDO, 32));
}

function nonceDe(indice: number): Buffer {
  const nonce = Buffer.alloc(12);
  nonce.writeUInt32BE(Math.floor(indice / 2 ** 32), 4);
  nonce.writeUInt32BE(indice >>> 0, 8);
  return nonce;
}

function aadDe(hashCabecera: Buffer, indice: number, ultimo: boolean): Buffer {
  const extra = Buffer.alloc(5);
  extra.writeUInt32BE(indice, 0);
  extra.writeUInt8(ultimo ? 1 : 0, 4);
  return Buffer.concat([hashCabecera, extra]);
}

const ceder = () => new Promise<void>((resolver) => setImmediate(resolver));

export interface CopiaEscrita {
  bytes: number;
  /** SHA-256 del archivo cifrado, para comprobar después una copia movida a otra carpeta. */
  sha256: string;
}

/**
 * Cifra `datos` (la instantánea de la base, en memoria) hacia `destino`.
 * Si algo falla, borra el .part y deja intacto cualquier archivo previo.
 */
export async function escribirCopia(
  datos: Buffer,
  llavero: Llavero,
  metadatos: MetadatosCopia,
  destino: string,
): Promise<CopiaEscrita> {
  const efimera = generateKeyPairSync('x25519');
  const efimeraPublica = efimera.publicKey.export({ format: 'der', type: 'spki' });
  const publica = Buffer.from(llavero.publica, 'base64');
  const clave = claveDeContenido(
    diffieHellman({ privateKey: efimera.privateKey, publicKey: clavePublica(llavero) }),
    efimeraPublica,
    publica,
  );
  const bloques = Math.max(1, Math.ceil(datos.length / TAMANO_BLOQUE));
  const cabecera: Cabecera = {
    formato: 'kiosquito-copia',
    version: 1,
    ...metadatos,
    llavero,
    efimera: efimeraPublica.toString('base64'),
    tamano: datos.length,
    bloques,
    tamanoBloque: TAMANO_BLOQUE,
  };
  const bytesCabecera = Buffer.from(JSON.stringify(cabecera), 'utf8');
  const hashCabecera = createHash('sha256').update(bytesCabecera).digest();
  // El hash de la base se calcula bloque a bloque, para no frenar el proceso con una base grande.
  const hashDatos = createHash('sha256');

  const parcial = `${destino}.part`;
  const hashArchivo = createHash('sha256');
  let bytes = 0;
  const archivo = await fs.promises.open(parcial, 'w');
  try {
    const largo = Buffer.alloc(4);
    largo.writeUInt32BE(bytesCabecera.length, 0);
    const inicio = Buffer.concat([MAGIA, largo, bytesCabecera]);
    bytes += await escribirTodo(archivo, inicio, hashArchivo);

    for (let indice = 0; indice < bloques; indice++) {
      const parte = datos.subarray(indice * TAMANO_BLOQUE, (indice + 1) * TAMANO_BLOQUE);
      hashDatos.update(parte);
      const cifrador = createCipheriv('aes-256-gcm', clave, nonceDe(indice));
      cifrador.setAAD(aadDe(hashCabecera, indice, indice === bloques - 1));
      const cifrado = Buffer.concat([cifrador.update(parte), cifrador.final()]);
      const largoBloque = Buffer.alloc(4);
      largoBloque.writeUInt32BE(cifrado.length, 0);
      bytes += await escribirTodo(archivo, Buffer.concat([largoBloque, cifrado, cifrador.getAuthTag()]), hashArchivo);
      await ceder();
    }
    await archivo.sync();
  } catch (error) {
    await archivo.close().catch(() => undefined);
    await fs.promises.rm(parcial, { force: true });
    throw error;
  }
  await archivo.close();

  try {
    // Se relee del disco y se descifra entera: lo que quedó escrito tiene que ser exactamente la base.
    const comprobacion = createHash('sha256');
    await recorrerBloques(parcial, clave, (parte) => {
      comprobacion.update(parte);
    });
    if (comprobacion.digest('hex') !== hashDatos.digest('hex')) throw new Error('La copia releída no coincide con la base');
    await fs.promises.rename(parcial, destino);
  } catch (error) {
    await fs.promises.rm(parcial, { force: true });
    throw error;
  } finally {
    clave.fill(0);
  }
  return { bytes, sha256: hashArchivo.digest('hex') };
}

async function escribirTodo(archivo: fs.promises.FileHandle, buffer: Buffer, hash: Hash): Promise<number> {
  let escrito = 0;
  while (escrito < buffer.length) {
    const { bytesWritten } = await archivo.write(buffer, escrito, buffer.length - escrito);
    escrito += bytesWritten;
  }
  hash.update(buffer);
  return buffer.length;
}

export interface CabeceraLeida {
  cabecera: Cabecera;
  hashCabecera: Buffer;
  inicioBloques: number;
}

/** Lee y valida la cabecera, sin pedir credenciales. */
export async function leerCabecera(ruta: string): Promise<CabeceraLeida> {
  let archivo: fs.promises.FileHandle;
  try {
    archivo = await fs.promises.open(ruta, 'r');
  } catch {
    throw new ErrorDominio('COPIA_INVALIDA', 'No se pudo leer el archivo. Fijate que el pendrive o la carpeta sigan conectados.');
  }
  try {
    const inicio = Buffer.alloc(MAGIA.length + 4);
    const { bytesRead } = await archivo.read(inicio, 0, inicio.length, 0);
    if (bytesRead !== inicio.length || !inicio.subarray(0, MAGIA.length).equals(MAGIA)) throw invalida();
    const largo = inicio.readUInt32BE(MAGIA.length);
    if (largo === 0 || largo > MAXIMO_CABECERA) throw invalida();
    const bytesCabecera = Buffer.alloc(largo);
    const leidos = await archivo.read(bytesCabecera, 0, largo, inicio.length);
    if (leidos.bytesRead !== largo) throw invalida();
    let json: unknown;
    try {
      json = JSON.parse(bytesCabecera.toString('utf8'));
    } catch {
      throw invalida();
    }
    const validacion = esquemaCabecera.safeParse(json);
    if (!validacion.success) throw invalida();
    const cabecera = validacion.data;
    if (cabecera.bloques !== Math.max(1, Math.ceil(cabecera.tamano / TAMANO_BLOQUE))) throw invalida();
    return {
      cabecera,
      hashCabecera: createHash('sha256').update(bytesCabecera).digest(),
      inicioBloques: inicio.length + largo,
    };
  } finally {
    await archivo.close();
  }
}

/** Clave del contenido a partir de la privada del comercio (ya desenvuelta con la credencial). */
export function claveConPrivada(cabecera: Cabecera, privadaDer: Buffer): Buffer {
  const privada: KeyObject = createPrivateKey({ key: privadaDer, format: 'der', type: 'pkcs8' });
  const efimera = Buffer.from(cabecera.efimera, 'base64');
  const efimeraPublica = clavePublica({ publica: cabecera.efimera });
  return claveDeContenido(
    diffieHellman({ privateKey: privada, publicKey: efimeraPublica }),
    efimera,
    Buffer.from(cabecera.llavero.publica, 'base64'),
  );
}

/**
 * Descifra la copia bloque por bloque y entrega cada parte en orden. Falla si falta un
 * bloque, sobra uno, alguno fue alterado o la cantidad de bytes no coincide.
 */
export async function recorrerBloques(
  ruta: string,
  clave: Buffer,
  alBloque: (parte: Buffer) => void | Promise<void>,
): Promise<void> {
  const { cabecera, hashCabecera, inicioBloques } = await leerCabecera(ruta);
  const archivo = await fs.promises.open(ruta, 'r');
  try {
    const { size } = await archivo.stat();
    let posicion = inicioBloques;
    let total = 0;
    const largo = Buffer.alloc(4);
    for (let indice = 0; indice < cabecera.bloques; indice++) {
      if ((await archivo.read(largo, 0, 4, posicion)).bytesRead !== 4) throw invalida();
      const largoCifrado = largo.readUInt32BE(0);
      if (largoCifrado > TAMANO_BLOQUE) throw invalida();
      const bloque = Buffer.alloc(largoCifrado + ETIQUETA);
      if ((await archivo.read(bloque, 0, bloque.length, posicion + 4)).bytesRead !== bloque.length) throw invalida();
      posicion += 4 + bloque.length;

      let parte: Buffer;
      try {
        const descifrador = createDecipheriv('aes-256-gcm', clave, nonceDe(indice));
        descifrador.setAAD(aadDe(hashCabecera, indice, indice === cabecera.bloques - 1));
        descifrador.setAuthTag(bloque.subarray(largoCifrado));
        parte = Buffer.concat([descifrador.update(bloque.subarray(0, largoCifrado)), descifrador.final()]);
      } catch {
        throw invalida();
      }
      total += parte.length;
      await alBloque(parte);
      await ceder();
    }
    if (posicion !== size || total !== cabecera.tamano) throw invalida();
  } finally {
    await archivo.close();
  }
}
