/**
 * Genera la clave que firma las actualizaciones.
 *   node scripts/claves-actualizaciones.mjs
 *
 * - KIOSQUITO_CLAVE_PRIVADA_ACTUALIZACIONES es SECRETA: guardala fuera del repositorio (y, si se
 *   publica desde GitHub, como secreto del repositorio). Quien la tenga puede publicar
 *   actualizaciones que las PCs aceptan. Es distinta de la del servidor de licencias a propósito:
 *   el servidor está en Internet; esta clave no tiene por qué estarlo.
 * - KIOSQUITO_CLAVE_PUBLICA_ACTUALIZACIONES va a las variables del repositorio para compilar.
 */
import { generateKeyPairSync } from 'node:crypto';

import { cargarClavePrivada } from './firmar.mjs';

const pem = generateKeyPairSync('ed25519').privateKey.export({ format: 'pem', type: 'pkcs8' }).toString();
const { kid, publica } = cargarClavePrivada(pem);
console.log('# SECRETA (no va al repositorio):');
console.log(`KIOSQUITO_CLAVE_PRIVADA_ACTUALIZACIONES=${Buffer.from(pem).toString('base64')}`);
console.log('');
console.log('# Pública (variable del repositorio para compilar los instaladores):');
console.log(`KIOSQUITO_CLAVE_PUBLICA_ACTUALIZACIONES=${kid}:${publica}`);
