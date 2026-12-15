/**
 * Ingreso al panel: usuario y contraseña (scrypt) → token firmado de 8 horas (jose, HS256).
 * El panel lo guarda en sessionStorage y lo manda en Authorization; no hay cookies, así que no
 * hay ataques de sitios cruzados que usen una sesión abierta.
 */
import { jwtVerify, SignJWT } from 'jose';

import { verificarHash } from './contrasenas.js';
import type { Pool } from './db.js';
import { errores } from './errores.js';
import { LimitePedidos } from './limite.js';
import { registrarEvento } from './servicio.js';

const EMISOR = 'kiosquito-licencias';
const DURACION_S = 8 * 60 * 60;

export class AccesoPanel {
  private readonly fallos = new LimitePedidos(5, 15 * 60_000);

  constructor(
    private readonly pool: Pool,
    private readonly secreto: Buffer,
  ) {}

  async ingresar(usuario: unknown, contrasena: unknown, ip: string): Promise<string> {
    if (typeof usuario !== 'string' || typeof contrasena !== 'string' || usuario.length > 60 || contrasena.length > 200) {
      throw errores.entrada();
    }
    const clave = `${ip}|${usuario.toLowerCase()}`;
    const fila = (await this.pool.query<{ hash_contrasena: string }>('SELECT hash_contrasena FROM administradores WHERE usuario = $1', [usuario])).rows[0];
    // Se calcula el hash aunque el usuario no exista, para no revelar cuáles existen por el tiempo de respuesta.
    const valida = await verificarHash(contrasena, fila?.hash_contrasena ?? 'scrypt$16$8$1$AAAAAAAAAAAAAAAAAAAAAA==$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=');
    if (!fila || !valida) {
      if (!this.fallos.permitir(clave)) throw errores.intentos();
      await registrarEvento(this.pool, usuario, 'PANEL_INGRESO_FALLIDO', { ip });
      throw errores.credenciales();
    }
    await registrarEvento(this.pool, usuario, 'PANEL_INGRESO', { ip });
    return new SignJWT({ usuario }).setProtectedHeader({ alg: 'HS256' }).setIssuer(EMISOR).setIssuedAt().setExpirationTime(`${DURACION_S}s`).sign(this.secreto);
  }

  async verificar(encabezado: string | undefined): Promise<string> {
    const [esquema, token] = (encabezado ?? '').split(' ');
    if (esquema !== 'Bearer' || !token) throw errores.noAutorizado();
    try {
      const { payload } = await jwtVerify(token, this.secreto, { issuer: EMISOR, algorithms: ['HS256'] });
      if (typeof payload.usuario !== 'string') throw new Error('sin usuario');
      return payload.usuario;
    } catch {
      throw errores.noAutorizado();
    }
  }
}
