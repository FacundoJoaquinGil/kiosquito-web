/**
 * npm run claves: genera la clave de firma (Ed25519) y el secreto del panel.
 *
 * - CLAVE_PRIVADA y SECRETO_PANEL van al .env del servidor (nunca al repositorio).
 * - La clave pública y su id van a la app de escritorio, en la variable de compilación
 *   KIOSQUITO_CLAVE_PUBLICA_LICENCIAS (ver desktop/README.md).
 * Si se pierde la clave privada, las licencias ya emitidas siguen valiendo, pero no se pueden
 * emitir nuevas que las apps actuales acepten: guardala también fuera del servidor.
 */
import { generateKeyPairSync, randomBytes } from 'crypto';

import { idDeClave } from '../src/firmas.js';

const { privateKey, publicKey } = generateKeyPairSync('ed25519');
const pem = privateKey.export({ format: 'pem', type: 'pkcs8' }).toString();
const publica = publicKey.export({ format: 'der', type: 'spki' }).toString('base64');

console.log('# Para el .env del servidor de licencias (secreto):');
console.log(`CLAVE_PRIVADA=${Buffer.from(pem).toString('base64')}`);
console.log(`SECRETO_PANEL=${randomBytes(32).toString('base64url')}`);
console.log(`TOKEN_EMISION=${randomBytes(32).toString('base64url')}`);
console.log('');
console.log('# Para compilar la app de escritorio (público):');
console.log(`KIOSQUITO_CLAVE_PUBLICA_LICENCIAS=${idDeClave(publicKey)}:${publica}`);
