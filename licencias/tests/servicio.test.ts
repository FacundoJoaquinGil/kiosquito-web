/**
 * Reglas de licencias y pruebas (decididas el 15/12/2026), contra PostgreSQL real.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { normalizarClave } from '../src/claves.js';
import type { Pool } from '../src/db.js';
import { Firmante, type DocumentoLicencia, type DocumentoPrueba } from '../src/firmas.js';
import { ServicioLicencias } from '../src/servicio.js';
import { APP, baseDePrueba, clavePrivadaPrueba, huella } from './ayudas.js';

let pool: Pool;
let cerrar: () => Promise<void>;
let firmante: Firmante;
let servicio: ServicioLicencias;
let reloj: Date;

beforeAll(async () => {
  ({ pool, cerrar } = await baseDePrueba('servicio'));
  firmante = new Firmante(clavePrivadaPrueba());
});

afterAll(async () => cerrar());

beforeEach(async () => {
  await pool.query('ALTER TABLE eventos DISABLE TRIGGER eventos_sin_borrar');
  await pool.query('ALTER TABLE pruebas DISABLE TRIGGER pruebas_sin_borrar');
  await pool.query('ALTER TABLE activaciones DISABLE TRIGGER activaciones_sin_borrar');
  await pool.query('ALTER TABLE licencias DISABLE TRIGGER licencias_sin_borrar');
  await pool.query('TRUNCATE eventos, pruebas, activaciones, licencias, clientes RESTART IDENTITY CASCADE');
  for (const t of ['eventos', 'pruebas', 'activaciones', 'licencias']) await pool.query(`ALTER TABLE ${t} ENABLE TRIGGER ${t}_sin_borrar`);
  reloj = new Date('2026-12-15T12:00:00Z');
  servicio = new ServicioLicencias(pool, firmante, () => reloj);
});

const leer = (documento: string) => firmante.leer(documento);

describe('emisión', () => {
  it('la primera licencia de un cliente es NUEVA y la siguiente, ADICIONAL', async () => {
    const primera = await servicio.emitir({ email: 'Maria@Kiosco.com', nombre: 'Kiosco El Sol' }, 'PANEL', 'admin');
    expect(primera.clave).toMatch(/^KQ(-[0-9A-HJKMNP-TV-Z]{5}){4}$/);
    expect(primera.licencia).toMatchObject({ email: 'maria@kiosco.com', tipo: 'NUEVA', edicion: 'MVP', activadaEn: null });
    const segunda = await servicio.emitir({ email: 'maria@kiosco.com' }, 'API', 'tienda');
    expect(segunda.licencia).toMatchObject({ tipo: 'ADICIONAL', nombre: 'Kiosco El Sol', origen: 'API' });
    // La clave no se guarda: solo su hash y los últimos caracteres.
    const filas = JSON.stringify((await pool.query('SELECT * FROM licencias')).rows);
    expect(filas).not.toContain(normalizarClave(primera.clave)!);
    expect(primera.licencia.claveFinal).toBe(normalizarClave(primera.clave)!.slice(-5));
  });

  it('rechaza un email inválido', async () => {
    await expect(servicio.emitir({ email: 'no-es-email' }, 'PANEL', 'admin')).rejects.toMatchObject({ codigo: 'EMAIL_INVALIDO' });
  });
});

describe('activación: una licencia, una PC, para siempre', () => {
  it('activa, firma un documento válido y se puede repetir en la misma PC', async () => {
    const { clave, licencia } = await servicio.emitir({ email: 'a@b.com' }, 'PANEL', 'admin');
    const r = await servicio.activar({ clave: clave.toLowerCase().replace(/-/g, ' '), huella: huella('pc1'), app: APP });
    const doc = leer(r.documento) as DocumentoLicencia;
    expect(doc).toMatchObject({ tipo: 'LICENCIA', id: licencia.id, clase: 'NUEVA', edicion: 'MVP', huella: huella('pc1') });

    // Reinstaló Windows (cambia el disco lógico) o cambió el disco: sigue siendo la misma PC.
    const otraVez = await servicio.activar({ clave, huella: huella('pc1', { disco: 'disco-nuevo' }), app: APP });
    expect((leer(otraVez.documento) as DocumentoLicencia).huella).toEqual(huella('pc1'));
  });

  it('rechaza otra PC, aunque comparta un componente', async () => {
    const { clave } = await servicio.emitir({ email: 'a@b.com' }, 'PANEL', 'admin');
    await servicio.activar({ clave, huella: huella('pc1'), app: APP });
    await expect(servicio.activar({ clave, huella: huella('pc2'), app: APP })).rejects.toMatchObject({ codigo: 'LICENCIA_EN_OTRA_PC' });
    await expect(
      servicio.activar({ clave, huella: huella('pc1', { placa: 'otra', cpu: 'otra' }), app: APP }),
    ).rejects.toMatchObject({ codigo: 'LICENCIA_EN_OTRA_PC' });
  });

  it('la base no deja cambiar ni borrar una activación', async () => {
    const { clave, licencia } = await servicio.emitir({ email: 'a@b.com' }, 'PANEL', 'admin');
    await servicio.activar({ clave, huella: huella('pc1'), app: APP });
    await expect(pool.query("UPDATE activaciones SET huella_placa = 'x'")).rejects.toThrow(/ACTIVACION_FIJA/);
    await expect(pool.query('DELETE FROM activaciones WHERE licencia_id = $1', [licencia.id])).rejects.toThrow(/REGISTRO_INMUTABLE/);
  });

  it('dos PCs activando la misma clave a la vez: solo una gana', async () => {
    const { clave } = await servicio.emitir({ email: 'a@b.com' }, 'PANEL', 'admin');
    const resultados = await Promise.allSettled([
      servicio.activar({ clave, huella: huella('pc1'), app: APP }),
      servicio.activar({ clave, huella: huella('pc2'), app: APP }),
    ]);
    expect(resultados.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
  });

  it('clave inexistente, mal formada o dada de baja', async () => {
    await expect(servicio.activar({ clave: 'KQ-AAAAA-AAAAA-AAAAA-AAAAA', huella: huella('pc1'), app: APP })).rejects.toMatchObject({
      codigo: 'CLAVE_INVALIDA',
    });
    await expect(servicio.activar({ clave: 'cualquier cosa', huella: huella('pc1'), app: APP })).rejects.toMatchObject({
      codigo: 'CLAVE_INVALIDA',
    });
    const { clave, licencia } = await servicio.emitir({ email: 'a@b.com' }, 'PANEL', 'admin');
    await servicio.revocar(licencia.id, 'Contracargo', 'admin');
    await expect(servicio.activar({ clave, huella: huella('pc1'), app: APP })).rejects.toMatchObject({ codigo: 'LICENCIA_REVOCADA' });
  });

  it('pide al menos 2 componentes de la PC', async () => {
    const { clave } = await servicio.emitir({ email: 'a@b.com' }, 'PANEL', 'admin');
    await expect(
      servicio.activar({ clave, huella: { ...huella('pc1'), cpu: null, disco: null }, app: APP }),
    ).rejects.toMatchObject({ codigo: 'HUELLA_INSUFICIENTE' });
  });
});

describe('prueba de 7 días por PC', () => {
  it('se da una vez por PC: reinstalar devuelve la misma; vencida, no hay otra aunque cambie el email', async () => {
    const r = await servicio.iniciarPrueba({ email: 'Juan@Mail.com', huella: huella('pc1'), app: APP });
    const doc = leer(r.documento) as DocumentoPrueba;
    expect(doc).toMatchObject({ tipo: 'PRUEBA', email: 'juan@mail.com', inicio: '2026-12-15T12:00:00.000Z', vence: '2026-12-22T12:00:00.000Z' });

    reloj = new Date('2026-12-18T12:00:00Z');
    const reinstalada = leer((await servicio.iniciarPrueba({ email: 'otro@mail.com', huella: huella('pc1', { disco: 'x' }), app: APP })).documento) as DocumentoPrueba;
    expect(reinstalada).toMatchObject({ id: doc.id, vence: doc.vence });

    reloj = new Date('2026-12-23T12:00:00Z');
    await expect(servicio.iniciarPrueba({ email: 'nuevo@mail.com', huella: huella('pc1'), app: APP })).rejects.toMatchObject({
      codigo: 'PRUEBA_USADA',
    });
    // Otra PC sí puede.
    await expect(servicio.iniciarPrueba({ email: 'nuevo@mail.com', huella: huella('pc2'), app: APP })).resolves.toMatchObject({ estado: 'VIGENTE' });
  });

  it('pide email válido', async () => {
    await expect(servicio.iniciarPrueba({ email: 'sin-arroba', huella: huella('pc1'), app: APP })).rejects.toMatchObject({
      codigo: 'EMAIL_INVALIDO',
    });
  });

  it('dos pedidos simultáneos de la misma PC crean una sola prueba', async () => {
    await Promise.all([1, 2, 3].map(() => servicio.iniciarPrueba({ email: 'a@b.com', huella: huella('pc1'), app: APP })));
    expect((await pool.query('SELECT count(*)::int AS n FROM pruebas')).rows[0]).toEqual({ n: 1 });
  });

  it('el administrador la extiende 7 días, una sola vez, y la app se entera al revisar', async () => {
    const r = await servicio.iniciarPrueba({ email: 'a@b.com', huella: huella('pc1'), app: APP });
    const doc = leer(r.documento) as DocumentoPrueba;
    reloj = new Date('2026-12-25T12:00:00Z'); // vencida hace 3 días
    const extendida = await servicio.extenderPrueba(doc.id, 'admin');
    expect(extendida).toMatchObject({ vence: '2027-01-01T12:00:00.000Z', vigente: true });
    await expect(servicio.extenderPrueba(doc.id, 'admin')).rejects.toMatchObject({ codigo: 'YA_EXTENDIDA' });

    const revisada = leer((await servicio.revisar({ documento: r.documento, huella: huella('pc1') })).documento) as DocumentoPrueba;
    expect(revisada.vence).toBe('2027-01-01T12:00:00.000Z');
    expect(revisada.emitido).toBe('2026-12-25T12:00:00.000Z');
  });
});

describe('revisión periódica', () => {
  it('licencia vigente: documento al día; dada de baja: documento de baja firmado', async () => {
    const { clave, licencia } = await servicio.emitir({ email: 'a@b.com' }, 'PANEL', 'admin');
    const { documento } = await servicio.activar({ clave, huella: huella('pc1'), app: APP });
    reloj = new Date('2027-01-10T12:00:00Z');
    const vigente = await servicio.revisar({ documento, huella: huella('pc1') });
    expect(vigente.estado).toBe('VIGENTE');
    expect((leer(vigente.documento) as DocumentoLicencia).emitido).toBe('2027-01-10T12:00:00.000Z');

    await servicio.revocar(licencia.id, 'Reembolso', 'admin');
    const baja = await servicio.revisar({ documento, huella: huella('pc1') });
    expect(baja.estado).toBe('BAJA');
    expect(leer(baja.documento)).toMatchObject({ tipo: 'BAJA', id: licencia.id, motivo: 'Reembolso' });
    expect((await servicio.licencias(licencia.id))[0]?.ultimaRevisionEn).toBe('2027-01-10T12:00:00.000Z');
  });

  it('rechaza documentos alterados, de otra clave o presentados desde otra PC', async () => {
    const { clave } = await servicio.emitir({ email: 'a@b.com' }, 'PANEL', 'admin');
    const { documento } = await servicio.activar({ clave, huella: huella('pc1'), app: APP });
    await expect(servicio.revisar({ documento, huella: huella('pc2') })).rejects.toMatchObject({ codigo: 'DOCUMENTO_INVALIDO' });
    const [prefijo, cuerpo, firma] = documento.split('.');
    const alterado = JSON.parse(Buffer.from(cuerpo!, 'base64url').toString());
    alterado.edicion = 'PREMIUM';
    const falso = `${prefijo}.${Buffer.from(JSON.stringify(alterado)).toString('base64url')}.${firma}`;
    await expect(servicio.revisar({ documento: falso, huella: huella('pc1') })).rejects.toMatchObject({ codigo: 'DOCUMENTO_INVALIDO' });
    const ajeno = new Firmante(clavePrivadaPrueba()).firmar({ ...alterado });
    await expect(servicio.revisar({ documento: ajeno, huella: huella('pc1') })).rejects.toMatchObject({ codigo: 'DOCUMENTO_INVALIDO' });
  });

  it('el registro de eventos guarda cada paso y no se puede borrar', async () => {
    const { clave } = await servicio.emitir({ email: 'a@b.com' }, 'PANEL', 'admin');
    await servicio.activar({ clave, huella: huella('pc1'), app: APP });
    await servicio.activar({ clave, huella: huella('pc2'), app: APP }).catch(() => undefined);
    expect((await servicio.eventos()).map((e) => e.tipo)).toEqual(['ACTIVACION_RECHAZADA_OTRA_PC', 'ACTIVACION', 'EMISION']);
    await expect(pool.query('DELETE FROM eventos')).rejects.toThrow(/REGISTRO_INMUTABLE/);
  });
});
