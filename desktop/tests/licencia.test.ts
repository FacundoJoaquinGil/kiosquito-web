/**
 * Etapa 9: licencia en la app. El servidor se simula firmando con la clave de desarrollo
 * (tests/fijas), con el mismo formato que licencias/src/firmas.ts. La compatibilidad con el
 * servidor real la cubre la prueba de punta a punta.
 */
import { createPrivateKey, randomUUID, sign } from 'crypto';
import fs from 'fs';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import type { Resultado } from '../src/shared/errores';
import type { EstadoLicencia } from '../src/shared/modelos';
import { abrirBase, type Base } from '../src/main/db/conexion';
import { MIGRACIONES } from '../src/main/db/migraciones';
import { migrar } from '../src/main/db/migrador';
import { crearProcesador } from '../src/main/ipc/procesador';
import { crearModulos } from '../src/main/modules';
import { CLAVE_DESARROLLO, Verificador, esMismaPc, type HuellaPc } from '../src/main/modules/licencia/documento';
import type { RespuestaHttp, ServicioLicencia, TransporteLicencias } from '../src/main/modules/licencia/servicio';
import { ServicioSistema } from '../src/main/modules/sistema/servicio';
import { hashComponente, huellaSimulada } from '../src/main/platform/huella';
import { Sesion } from '../src/main/sesion';
import { ENTORNO_PRUEBA, carpetaTemporal } from './ayudas';

const PRIVADA = createPrivateKey(fs.readFileSync(path.join(__dirname, 'fijas/licencias-desarrollo.pem'), 'utf8'));
const DIA = 24 * 60 * 60 * 1000;

function firmar(documento: Record<string, unknown>, kid = CLAVE_DESARROLLO.kid, clave = PRIVADA): string {
  const cuerpo = `KQ1.${Buffer.from(JSON.stringify({ v: 1, kid, ...documento })).toString('base64url')}`;
  return `${cuerpo}.${sign(null, Buffer.from(cuerpo), clave).toString('base64url')}`;
}

/** Servidor simulado con las mismas respuestas que el real. */
class ServidorSimulado implements TransporteLicencias {
  enLinea = true;
  ahora = new Date('2026-12-15T12:00:00Z');
  vencePrueba: Date | null = null;
  bajas = new Set<string>();
  pedidos: string[] = [];
  respuestaForzada: RespuestaHttp | null = null;
  private pruebaId = randomUUID();
  private licenciaId = randomUUID();

  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- el servidor simulado lee cuerpos de distintas formas
  async post(ruta: string, cuerpo: any): Promise<RespuestaHttp> {
    this.pedidos.push(ruta);
    if (!this.enLinea) throw new Error('ECONNREFUSED');
    if (this.respuestaForzada) return this.respuestaForzada;
    const emitido = this.ahora.toISOString();
    if (ruta === '/api/v1/activar') {
      if (cuerpo.clave !== 'KQ-BUENA') {
        return { estado: 404, datos: { error: { codigo: 'CLAVE_INVALIDA', mensaje: 'La clave de licencia no es correcta.' } } };
      }
      const documento = firmar({ tipo: 'LICENCIA', id: this.licenciaId, clase: 'NUEVA', edicion: 'MVP', cliente: 'maria@kiosco.com', huella: cuerpo.huella, activada: emitido, emitido });
      return { estado: 200, datos: { documento, estado: 'VIGENTE' } };
    }
    if (ruta === '/api/v1/prueba') {
      this.vencePrueba ??= new Date(this.ahora.getTime() + 7 * DIA);
      const documento = firmar({ tipo: 'PRUEBA', id: this.pruebaId, email: cuerpo.email, huella: cuerpo.huella, inicio: emitido, vence: this.vencePrueba.toISOString(), emitido });
      return { estado: 200, datos: { documento, estado: 'VIGENTE' } };
    }
    if (ruta === '/api/v1/revisar') {
      const doc = JSON.parse(Buffer.from(cuerpo.documento.split('.')[1], 'base64url').toString());
      if (this.bajas.has(doc.id)) {
        return { estado: 200, datos: { documento: firmar({ tipo: 'BAJA', id: doc.id, huella: doc.huella, motivo: 'Contracargo', emitido }), estado: 'BAJA' } };
      }
      const renovado = doc.tipo === 'PRUEBA' ? { ...doc, vence: this.vencePrueba!.toISOString(), emitido } : { ...doc, emitido };
      delete renovado.v;
      delete renovado.kid;
      return { estado: 200, datos: { documento: firmar(renovado), estado: 'VIGENTE' } };
    }
    return { estado: 404, datos: null };
  }
}

let carpeta: ReturnType<typeof carpetaTemporal>;
let db: Base;
let sesion: Sesion;
let servidor: ServidorSimulado;
let reloj: Date;
let huella: HuellaPc;
let licencia: ServicioLicencia;
let procesar: ReturnType<typeof crearProcesador>;
let archivo: string;

function armar(opciones: { transporte?: TransporteLicencias | null; claves?: boolean } = {}): void {
  sesion = new Sesion();
  const modulos = crearModulos(db, new ServicioSistema(db, { ...ENTORNO_PRUEBA, rutaBase: db.name }), sesion, {
    fecha: () => reloj,
    licencia: {
      archivo,
      verificador: new Verificador(opciones.claves === false ? [] : [CLAVE_DESARROLLO]),
      huella: async () => huella,
      transporte: opciones.transporte === undefined ? servidor : opciones.transporte,
      app: { version: '0.1.0', variante: 'moderno' },
    },
  });
  licencia = modulos.licencia;
  procesar = crearProcesador({
    manejadores: modulos.manejadores,
    bloqueo: (canal) => modulos.respaldos.bloqueo(canal) ?? modulos.licencia.bloqueo(canal),
    rolActual: () => sesion.rol(),
    remitenteValido: () => true,
    registrarError: () => undefined,
  });
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- cada prueba lee los datos que le interesan
async function llamar(canal: string, entrada?: unknown): Promise<Resultado<any>> {
  return procesar(canal, { id: 1, url: 'app://kiosquito/' }, entrada);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- ídem
async function datos<T = any>(canal: string, entrada?: unknown): Promise<T> {
  const r = await llamar(canal, entrada);
  if (!r.ok) throw new Error(`${canal}: ${r.error.codigo} ${r.error.mensaje}`);
  return r.datos as T;
}

const CONFIGURACION = {
  comercio: { nombre: 'Kiosco El Sol', propietario: 'María', cuit: '', direccion: '', telefono: '' },
  contrasenaPropietario: 'mostrador-2026',
  contrasenaEmpleado: '1234',
};
const PRODUCTO = { nombre: 'Alfajor', codigo: '', descripcion: '', categoriaId: null, unidadVenta: 'UNIDAD', precioCentavos: 1000, stockMinimoMilesimas: null, stockInicialMilesimas: 0 };

beforeEach(async () => {
  carpeta = carpetaTemporal();
  db = abrirBase(path.join(carpeta.ruta, 'kiosquito.db'));
  await migrar(db, MIGRACIONES);
  archivo = path.join(carpeta.ruta, 'licencia.json');
  servidor = new ServidorSimulado();
  reloj = new Date('2026-12-15T12:00:00Z');
  huella = huellaSimulada('pc1');
  armar();
});

afterEach(() => {
  db.close();
  carpeta.borrar();
});

describe('sin licencia', () => {
  it('empieza sin licencia; hasta verificarla, las operaciones nuevas esperan', async () => {
    expect(await llamar('comercio:configurar', CONFIGURACION)).toMatchObject({ ok: false, error: { codigo: 'LICENCIA_VERIFICANDO' } });
    const estado = await datos<EstadoLicencia>('licencia:estado');
    expect(estado).toMatchObject({ modo: 'SIN_LICENCIA', puedeOperar: false, servidorConfigurado: true });
    expect(await llamar('comercio:configurar', CONFIGURACION)).toMatchObject({ ok: false, error: { codigo: 'SIN_LICENCIA' } });
    // Consultas y diagnóstico siguen disponibles.
    expect((await llamar('comercio:estado')).ok).toBe(true);
    expect((await llamar('sistema:info')).ok).toBe(true);
  });

  it('una compilación sin claves ni servidor lo dice al intentar activar', async () => {
    armar({ transporte: null, claves: false });
    expect(await datos('licencia:estado')).toMatchObject({ servidorConfigurado: false });
    expect(await llamar('licencia:activar', { clave: 'KQ-BUENA' })).toMatchObject({ ok: false, error: { codigo: 'SIN_CONEXION' } });
  });

  it('sin Internet se avisa y no cambia nada', async () => {
    servidor.enLinea = false;
    expect(await llamar('licencia:probar', { email: 'juan@mail.com' })).toMatchObject({ ok: false, error: { codigo: 'SIN_CONEXION' } });
    expect(fs.existsSync(archivo)).toBe(false);
  });
});

describe('activación', () => {
  it('antes de configurar el comercio activa cualquiera; después, solo el propietario', async () => {
    expect(await llamar('licencia:activar', { clave: 'KQ-MALA' })).toMatchObject({
      ok: false,
      error: { codigo: 'LICENCIA_RECHAZADA', mensaje: 'La clave de licencia no es correcta.' },
    });
    expect(await datos('licencia:activar', { clave: 'KQ-BUENA' })).toMatchObject({ modo: 'ACTIVA', puedeOperar: true, edicion: 'MVP', titular: 'maria@kiosco.com' });
    await datos('comercio:configurar', CONFIGURACION);
    expect((await datos('productos:crear', PRODUCTO)).nombre).toBe('Alfajor');

    await datos('acceso:cerrarSesion');
    await datos('acceso:iniciarSesion', { rol: 'EMPLOYEE', contrasena: '1234' });
    expect(await llamar('licencia:activar', { clave: 'KQ-BUENA' })).toMatchObject({ ok: false, error: { codigo: 'NO_AUTORIZADO' } });
    expect(await llamar('licencia:revisar')).toMatchObject({ ok: false, error: { codigo: 'NO_AUTORIZADO' } });
  });

  it('la licencia no está en la base: una copia de seguridad no la lleva', async () => {
    await datos('licencia:activar', { clave: 'KQ-BUENA' });
    expect(fs.readFileSync(archivo, 'utf8')).toContain('KQ1.');
    expect(db.serialize().includes(Buffer.from('KQ1.'))).toBe(false);
  });

  it('el archivo copiado a otra PC no sirve; reinstalar Windows en la misma PC, sí', async () => {
    await datos('licencia:activar', { clave: 'KQ-BUENA' });
    huella = huellaSimulada('pc2');
    armar();
    expect(await datos('licencia:estado')).toMatchObject({ modo: 'OTRA_PC', puedeOperar: false });
    huella = huellaSimulada('pc1;disco=disco-nuevo');
    armar();
    expect(await datos('licencia:estado')).toMatchObject({ modo: 'ACTIVA' });
  });

  it('un archivo alterado o una respuesta firmada con otra clave no valen', async () => {
    await datos('licencia:activar', { clave: 'KQ-BUENA' });
    const guardado = JSON.parse(fs.readFileSync(archivo, 'utf8'));
    const [p, cuerpo, firma] = guardado.documento.split('.');
    const alterado = JSON.parse(Buffer.from(cuerpo, 'base64url').toString());
    alterado.edicion = 'PREMIUM';
    fs.writeFileSync(archivo, JSON.stringify({ ...guardado, documento: `${p}.${Buffer.from(JSON.stringify(alterado)).toString('base64url')}.${firma}` }));
    armar();
    expect(await datos('licencia:estado')).toMatchObject({ modo: 'SIN_LICENCIA' });

    const { privateKey } = await import('crypto').then((c) => c.generateKeyPairSync('ed25519'));
    servidor.respuestaForzada = {
      estado: 200,
      datos: { documento: firmar({ tipo: 'LICENCIA', id: 'x', clase: 'NUEVA', edicion: 'PREMIUM', cliente: 'x@y.com', huella, activada: reloj.toISOString(), emitido: reloj.toISOString() }, CLAVE_DESARROLLO.kid, privateKey), estado: 'VIGENTE' },
    };
    expect(await llamar('licencia:activar', { clave: 'KQ-BUENA' })).toMatchObject({ ok: false, error: { codigo: 'LICENCIA_RECHAZADA' } });
    expect(await datos('licencia:estado')).toMatchObject({ modo: 'SIN_LICENCIA' });
  });
});

describe('prueba de 7 días', () => {
  it('vigente 7 días; al vencer, modo consulta: se consulta y se copian datos, pero no se vende', async () => {
    expect(await datos('licencia:probar', { email: 'Juan@Mail.com' })).toMatchObject({ modo: 'PRUEBA', diasRestantes: 7, titular: 'juan@mail.com' });
    await datos('comercio:configurar', CONFIGURACION);
    await datos('productos:crear', PRODUCTO);

    reloj = new Date('2026-12-22T12:00:01Z');
    // Vence con la app abierta: el siguiente intento ya está bloqueado.
    expect(await llamar('productos:crear', PRODUCTO)).toMatchObject({ ok: false, error: { codigo: 'SIN_LICENCIA' } });
    expect(await datos('licencia:estado')).toMatchObject({ modo: 'PRUEBA_VENCIDA', puedeOperar: false });
    expect((await datos('productos:listar')).length).toBe(1);
    expect((await llamar('respaldos:configurar', { contrasena: 'copias-seguras-2026' })).ok).toBe(true);
    expect((await llamar('respaldos:crear')).ok).toBe(true);
  });

  it('atrasar el reloj no suma días', async () => {
    await datos('licencia:probar', { email: 'juan@mail.com' });
    reloj = new Date('2026-12-20T12:00:00Z');
    expect(await datos('licencia:estado')).toMatchObject({ diasRestantes: 2 });
    await licencia.escriturasPendientes();
    reloj = new Date('2026-12-15T12:00:00Z');
    armar();
    expect(await datos('licencia:estado')).toMatchObject({ modo: 'PRUEBA', diasRestantes: 2 });
    reloj = new Date('2026-12-01T12:00:00Z');
    expect(await datos('licencia:estado')).toMatchObject({ diasRestantes: 2 });
  });

  it('si el administrador la extiende, la app se entera al revisar', async () => {
    await datos('licencia:probar', { email: 'juan@mail.com' });
    await datos('comercio:configurar', CONFIGURACION);
    reloj = servidor.ahora = new Date('2026-12-23T12:00:00Z');
    expect(await datos('licencia:estado')).toMatchObject({ modo: 'PRUEBA_VENCIDA' });
    servidor.vencePrueba = new Date('2026-12-30T12:00:00Z');
    expect(await datos('licencia:revisar')).toMatchObject({ modo: 'PRUEBA', diasRestantes: 7 });
  });
});

it('anotar la fecha no frena el proceso y no pisa una licencia recién activada (etapa 11)', async () => {
  await datos('licencia:probar', { email: 'juan@mail.com' });
  reloj = new Date('2026-12-18T12:00:00Z');
  // Esta consulta deja en fila la fecha nueva; la activación guarda enseguida y la fila termina después.
  expect(await datos('licencia:estado')).toMatchObject({ modo: 'PRUEBA' });
  await datos('licencia:activar', { clave: 'KQ-BUENA' });
  await licencia.escriturasPendientes();
  const guardado = JSON.parse(fs.readFileSync(archivo, 'utf8')) as { documento: string; fechaMaxima: string };
  expect(guardado.fechaMaxima).toBe('2026-12-18T12:00:00.000Z');
  armar();
  expect(await datos('licencia:estado')).toMatchObject({ modo: 'ACTIVA' });
  // Dentro de la misma hora no se vuelve a escribir.
  const antes = fs.statSync(archivo).mtimeMs;
  reloj = new Date('2026-12-18T12:30:00Z');
  await datos('licencia:estado');
  await licencia.escriturasPendientes();
  expect(fs.statSync(archivo).mtimeMs).toBe(antes);
});

describe('revisión periódica', () => {
  beforeEach(async () => {
    await datos('licencia:activar', { clave: 'KQ-BUENA' });
    await datos('comercio:configurar', CONFIGURACION);
  });

  it('sin Internet no pasa nada (la de fondo) o se avisa (la que pide el propietario)', async () => {
    servidor.enLinea = false;
    expect(await licencia.revisar(true)).toMatchObject({ modo: 'ACTIVA' });
    expect(await llamar('licencia:revisar')).toMatchObject({ ok: false, error: { codigo: 'SIN_CONEXION' } });
    expect((await datos('productos:crear', PRODUCTO)).nombre).toBe('Alfajor');
  });

  it('una licencia dada de baja pasa a modo consulta y se queda así', async () => {
    const id = JSON.parse(Buffer.from(JSON.parse(fs.readFileSync(archivo, 'utf8')).documento.split('.')[1], 'base64url').toString()).id;
    servidor.bajas.add(id);
    expect(await licencia.revisar(true)).toMatchObject({ modo: 'BAJA', motivoBaja: 'Contracargo', puedeOperar: false });
    expect(await llamar('productos:crear', PRODUCTO)).toMatchObject({ ok: false, error: { codigo: 'SIN_LICENCIA' } });
    armar();
    expect(await datos('licencia:estado')).toMatchObject({ modo: 'BAJA' });
  });
});

describe('huella de la PC', () => {
  it('descarta valores genéricos de fábrica y usa 2 de 3 componentes', () => {
    expect(hashComponente('placa', 'To be filled by O.E.M.')).toBeNull();
    expect(hashComponente('placa', '03000200-0400-0500-0006-000700080009')).toBeNull();
    expect(hashComponente('cpu', 'BFEBFBFF000306C3')).toMatch(/^[0-9a-f]{64}$/);
    expect(hashComponente('disco', ' wd-123 ')).toBe(hashComponente('disco', 'WD-123'));
    expect(esMismaPc(huellaSimulada('pc1'), huellaSimulada('pc1;disco=x'))).toBe(true);
    expect(esMismaPc(huellaSimulada('pc1'), huellaSimulada('pc1;disco=x;cpu=y'))).toBe(false);
    expect(new Verificador([CLAVE_DESARROLLO]).leer('KQ1.basura.firma')).toBeNull();
  });
});
