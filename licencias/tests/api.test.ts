/** API HTTP y panel: lo que reciben la app de escritorio, la futura tienda y el administrador. */
import fs from 'fs';
import os from 'os';
import path from 'path';
import type { AddressInfo } from 'net';
import type { Server } from 'http';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { crearApp } from '../src/app.js';
import { crearHash } from '../src/contrasenas.js';
import type { Pool } from '../src/db.js';
import { Firmante } from '../src/firmas.js';
import { AccesoPanel } from '../src/panel-auth.js';
import { ServicioLicencias } from '../src/servicio.js';
import { APP, baseDePrueba, clavePrivadaPrueba, huella } from './ayudas.js';

const TOKEN = 'token-de-emision-de-prueba-0123456789-abcdef';
let pool: Pool;
let cerrar: () => Promise<void>;
let servidor: Server;
let base: string;
const carpetaActualizaciones = fs.mkdtempSync(path.join(os.tmpdir(), 'kiosquito-act-'));

beforeAll(async () => {
  ({ pool, cerrar } = await baseDePrueba('api'));
  await pool.query('INSERT INTO administradores (usuario, hash_contrasena) VALUES ($1, $2)', ['admin', await crearHash('clave-del-panel-2026')]);
  const app = crearApp({
    servicio: new ServicioLicencias(pool, new Firmante(clavePrivadaPrueba())),
    panel: new AccesoPanel(pool, Buffer.alloc(32, 7)),
    tokenEmision: TOKEN,
    carpetaActualizaciones,
  });
  fs.writeFileSync(path.join(carpetaActualizaciones, 'moderno-x64.json'), JSON.stringify({ manifiesto: 'KQ1.x.y' }));
  fs.writeFileSync(path.join(carpetaActualizaciones, '.secreto'), 'no');
  servidor = app.listen(0);
  base = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}`;
});

afterAll(async () => {
  servidor.close();
  await cerrar();
});

async function pedir(ruta: string, cuerpo?: unknown, token?: string): Promise<{ estado: number; datos: any; encabezados: Headers }> {
  const respuesta = await fetch(base + ruta, {
    method: cuerpo === undefined ? 'GET' : 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: cuerpo === undefined ? undefined : typeof cuerpo === 'string' ? cuerpo : JSON.stringify(cuerpo),
  });
  const texto = await respuesta.text();
  let datos: unknown = texto;
  try {
    datos = JSON.parse(texto);
  } catch {
    // HTML del panel.
  }
  return { estado: respuesta.status, datos, encabezados: respuesta.headers };
}

describe('API de la app', () => {
  it('salud, errores con código y mensaje, y entrada mal formada', async () => {
    expect((await pedir('/api/v1/salud')).datos).toMatchObject({ estado: 'ok' });
    const sinClave = await pedir('/api/v1/activar', { clave: 'KQ-00000-00000-00000-00000', huella: huella('pc1'), app: APP });
    expect(sinClave).toMatchObject({ estado: 404, datos: { error: { codigo: 'CLAVE_INVALIDA' } } });
    expect(await pedir('/api/v1/prueba', '{no es json')).toMatchObject({ estado: 400, datos: { error: { codigo: 'ENTRADA_INVALIDA' } } });
    expect(await pedir('/api/v1/prueba', { email: 'a@b.com', huella: { placa: 'x' }, app: APP })).toMatchObject({ estado: 400 });
  });

  it('emisión por API solo con el token; después la app activa con la clave', async () => {
    expect(await pedir('/api/v1/emitir', { email: 'tienda@cliente.com' })).toMatchObject({ estado: 401 });
    expect(await pedir('/api/v1/emitir', { email: 'tienda@cliente.com' }, 'otro-token')).toMatchObject({ estado: 401 });
    const emitida = await pedir('/api/v1/emitir', { email: 'tienda@cliente.com', edicion: 'MVP' }, TOKEN);
    expect(emitida).toMatchObject({ estado: 200, datos: { licencia: { origen: 'API', tipo: 'NUEVA' } } });
    const activada = await pedir('/api/v1/activar', { clave: emitida.datos.clave, huella: huella('pc9'), app: APP });
    expect(activada).toMatchObject({ estado: 200, datos: { estado: 'VIGENTE' } });
    expect(activada.datos.documento).toMatch(/^KQ1\./);
  });
});

describe('actualizaciones', () => {
  it('sirve los manifiestos e instaladores publicados y nada más', async () => {
    expect(await pedir('/actualizaciones/moderno-x64.json')).toMatchObject({ estado: 200, datos: { manifiesto: 'KQ1.x.y' } });
    expect((await pedir('/actualizaciones/clasico-ia32.json')).estado).toBe(404);
    expect((await pedir('/actualizaciones/.secreto')).estado).not.toBe(200);
    expect((await pedir('/actualizaciones/..%2f..%2fetc%2fpasswd')).estado).not.toBe(200);
  });
});

describe('panel de administración', () => {
  it('se sirve con encabezados de seguridad y la API exige ingresar', async () => {
    const pagina = await pedir('/admin/');
    expect(pagina.estado).toBe(200);
    expect(String(pagina.datos)).toContain('Licencias de Kiosquito');
    expect(pagina.encabezados.get('content-security-policy')).toContain("script-src 'self'");
    expect(pagina.encabezados.get('x-frame-options')).toBe('DENY');
    expect(await pedir('/admin/api/licencias')).toMatchObject({ estado: 401 });
    expect(await pedir('/admin/api/licencias', undefined, 'token-falso')).toMatchObject({ estado: 401 });
  });

  it('ingresar, emitir, buscar, dar de baja, extender pruebas y ver el registro', async () => {
    expect(await pedir('/admin/api/ingresar', { usuario: 'admin', contrasena: 'mal' })).toMatchObject({
      estado: 401,
      datos: { error: { codigo: 'CREDENCIALES_INVALIDAS' } },
    });
    const { token } = (await pedir('/admin/api/ingresar', { usuario: 'admin', contrasena: 'clave-del-panel-2026' })).datos;
    expect(typeof token).toBe('string');

    const emitida = await pedir('/admin/api/licencias', { email: 'panel@cliente.com', nombre: 'Almacén Don José', edicion: 'MVP', nota: 'Transferencia 123' }, token);
    expect(emitida).toMatchObject({ estado: 200, datos: { licencia: { tipo: 'NUEVA', origen: 'PANEL' } } });
    const lista = (await pedir('/admin/api/licencias?buscar=don jos', undefined, token)).datos;
    expect(lista.map((l: { email: string }) => l.email)).toEqual(['panel@cliente.com']);
    const porClave = (await pedir(`/admin/api/licencias?buscar=${emitida.datos.clave.slice(-5)}`, undefined, token)).datos;
    expect(porClave).toHaveLength(1);

    const baja = await pedir(`/admin/api/licencias/${emitida.datos.licencia.id}/revocar`, { motivo: 'Contracargo' }, token);
    expect(baja).toMatchObject({ estado: 200, datos: { motivoRevocacion: 'Contracargo' } });

    await pedir('/api/v1/prueba', { email: 'prueba@cliente.com', huella: huella('pc5'), app: APP });
    const pruebas = (await pedir('/admin/api/pruebas?buscar=prueba@', undefined, token)).datos;
    expect(pruebas).toHaveLength(1);
    expect(await pedir(`/admin/api/pruebas/${pruebas[0].id}/extender`, {}, token)).toMatchObject({ estado: 200 });
    expect(await pedir(`/admin/api/pruebas/${pruebas[0].id}/extender`, {}, token)).toMatchObject({ estado: 409 });
    expect(await pedir('/admin/api/pruebas/no-es-uuid/extender', {}, token)).toMatchObject({ estado: 404 });

    const eventos = (await pedir('/admin/api/eventos', undefined, token)).datos.map((e: { tipo: string }) => e.tipo);
    expect(eventos).toEqual(expect.arrayContaining(['PANEL_INGRESO', 'PANEL_INGRESO_FALLIDO', 'EMISION', 'BAJA', 'PRUEBA', 'PRUEBA_EXTENDIDA']));
  });

  it('frena la adivinación de la contraseña del panel', async () => {
    let ultimo = 0;
    for (let i = 0; i < 6; i++) ultimo = (await pedir('/admin/api/ingresar', { usuario: 'admin', contrasena: `mal-${i}` })).estado;
    expect(ultimo).toBe(429);
  });
});

// Al final: deja agotado el límite de pedidos de esta IP.
describe('límite de pedidos', () => {
  it('frena a quien prueba claves en masa (30 pedidos cada 10 minutos por IP)', async () => {
    let ultimo = 0;
    for (let i = 0; i < 31; i++) ultimo = (await pedir('/api/v1/activar', { clave: 'KQ-11111-11111-11111-11111', huella: huella('pc1'), app: APP })).estado;
    expect(ultimo).toBe(429);
  });
});
