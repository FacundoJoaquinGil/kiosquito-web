/**
 * Etapa 10: actualizaciones firmadas, autorizadas por el propietario, con copia previa y vuelta atrás.
 * El servidor se simula; los manifiestos se firman con la clave de desarrollo (tests/fijas).
 */
import { createHash, createPrivateKey, generateKeyPairSync, sign, type KeyObject } from 'crypto';
import fs from 'fs';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import type { Resultado } from '../src/shared/errores';
import type { EstadoActualizaciones } from '../src/shared/modelos';
import { abrirBase, type Base } from '../src/main/db/conexion';
import { MIGRACIONES } from '../src/main/db/migraciones';
import { migrar } from '../src/main/db/migrador';
import { crearProcesador } from '../src/main/ipc/procesador';
import { crearModulos } from '../src/main/modules';
import { instaladorParaVolver, leerGuardado, registrarInicio } from '../src/main/modules/actualizaciones/guardado';
import { CLAVE_DESARROLLO_ACTUALIZACIONES, compararVersiones } from '../src/main/modules/actualizaciones/manifiesto';
import { ARGUMENTOS_INSTALADOR, type ServicioActualizaciones, type TransporteDescargas } from '../src/main/modules/actualizaciones/servicio';
import { ServicioSistema } from '../src/main/modules/sistema/servicio';
import { ClavesPublicas } from '../src/main/platform/firmas';
import { Sesion } from '../src/main/sesion';
import { ENTORNO_PRUEBA, carpetaTemporal } from './ayudas';

const PRIVADA = createPrivateKey(fs.readFileSync(path.join(__dirname, 'fijas/actualizaciones-desarrollo.pem'), 'utf8'));
const URL = 'https://licencias.ejemplo/actualizaciones';

function firmar(datos: Record<string, unknown>, clave: KeyObject = PRIVADA, kid = CLAVE_DESARROLLO_ACTUALIZACIONES.kid): string {
  const cuerpo = `KQ1.${Buffer.from(JSON.stringify({ v: 1, kid, ...datos })).toString('base64url')}`;
  return `${cuerpo}.${sign(null, Buffer.from(cuerpo), clave).toString('base64url')}`;
}

function manifiesto(version: string, instalador: Buffer, cambios: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    tipo: 'ACTUALIZACION',
    version,
    variante: 'moderno',
    arch: 'x64',
    archivo: `Kiosquito-${version}-moderno-x64.exe`,
    tamano: instalador.length,
    sha512: createHash('sha512').update(instalador).digest('base64'),
    notas: `Novedades de la ${version}`,
    publicada: '2026-12-20T12:00:00.000Z',
    ...cambios,
  };
}

/** Carpeta pública simulada: nombre de archivo → contenido. */
class ServidorSimulado implements TransporteDescargas {
  archivos = new Map<string, Buffer | string>();
  enLinea = true;
  descargas = 0;

  publicar(version: string, instalador: Buffer, cambios: Record<string, unknown> = {}, clave?: KeyObject): void {
    const datos = manifiesto(version, instalador, cambios);
    this.archivos.set('moderno-x64.json', JSON.stringify({ manifiesto: firmar(datos, clave) }));
    this.archivos.set(String(datos.archivo), instalador);
  }

  async obtener(url: string) {
    if (!this.enLinea) throw new Error('sin red');
    const contenido = this.archivos.get(url.slice(URL.length + 1));
    return contenido === undefined ? { estado: 404, datos: null } : { estado: 200, datos: JSON.parse(String(contenido)) };
  }

  async descargar(url: string, destino: string, alProgreso: (bytes: number) => void) {
    if (!this.enLinea) throw new Error('sin red');
    this.descargas++;
    const contenido = this.archivos.get(decodeURIComponent(url.slice(URL.length + 1)));
    if (!Buffer.isBuffer(contenido)) throw new Error('404');
    alProgreso(contenido.length / 2);
    fs.writeFileSync(destino, contenido);
    alProgreso(contenido.length);
  }
}

let carpeta: ReturnType<typeof carpetaTemporal>;
let db: Base;
let sesion: Sesion;
let servidor: ServidorSimulado;
let actualizaciones: ServicioActualizaciones;
let procesar: ReturnType<typeof crearProcesador>;
let ejecutados: Array<{ ruta: string; argumentos: string[] }>;
let libre: number;
let carpetaActualizaciones: string;

/** Rearma los servicios (como al reabrir Kiosquito) conservando la sesión del propietario. */
function armar(opciones: { url?: string | null; version?: string } = {}): void {
  const modulos = crearModulos(db, new ServicioSistema(db, { ...ENTORNO_PRUEBA, rutaBase: db.name }), sesion, {
    actualizaciones: {
      carpeta: carpetaActualizaciones,
      versionActual: opciones.version ?? '0.1.0',
      variante: 'moderno',
      arch: 'x64',
      url: opciones.url === undefined ? URL : opciones.url,
      claves: new ClavesPublicas([CLAVE_DESARROLLO_ACTUALIZACIONES]),
      transporte: servidor,
      espacioLibre: async () => libre,
      ejecutarInstalador: (ruta, argumentos) => ejecutados.push({ ruta, argumentos }),
    },
  });
  actualizaciones = modulos.actualizaciones;
  procesar = crearProcesador({
    manejadores: modulos.manejadores,
    bloqueo: (canal) => modulos.actualizaciones.bloqueo(canal) ?? modulos.respaldos.bloqueo(canal),
    rolActual: () => sesion.rol(),
    remitenteValido: () => true,
    registrarError: () => undefined,
  });
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- cada prueba lee lo que le interesa
async function llamar(canal: string, entrada?: unknown): Promise<Resultado<any>> {
  return procesar(canal, { id: 1, url: 'app://kiosquito/' }, entrada);
}

async function datos<T = EstadoActualizaciones>(canal: string, entrada?: unknown): Promise<T> {
  const r = await llamar(canal, entrada);
  if (!r.ok) throw new Error(`${canal}: ${r.error.codigo} ${r.error.mensaje}`);
  return r.datos as T;
}

async function esperarFase(fase: string): Promise<EstadoActualizaciones> {
  for (let i = 0; i < 100; i++) {
    const estado = actualizaciones.estado();
    if (estado.fase === fase) return estado;
    await new Promise((r) => setTimeout(r, 20));
  }
  throw new Error(`No llegó a ${fase}: ${actualizaciones.estado().fase}`);
}

const INSTALADOR = Buffer.concat([Buffer.from('MZ'), Buffer.alloc(300_000, 7)]);

beforeEach(async () => {
  carpeta = carpetaTemporal();
  carpetaActualizaciones = path.join(carpeta.ruta, 'actualizaciones');
  db = abrirBase(path.join(carpeta.ruta, 'kiosquito.db'));
  await migrar(db, MIGRACIONES);
  servidor = new ServidorSimulado();
  ejecutados = [];
  libre = 10 * 1024 ** 3;
  sesion = new Sesion();
  armar();
  await datos('comercio:configurar', {
    comercio: { nombre: 'Kiosco El Sol', propietario: 'María', cuit: '', direccion: '', telefono: '' },
    contrasenaPropietario: 'mostrador-2026',
    contrasenaEmpleado: '1234',
  });
});

afterEach(() => {
  db.close();
  carpeta.borrar();
});

describe('buscar', () => {
  it('sin servidor configurado no busca', async () => {
    armar({ url: null });
    expect(await datos('actualizaciones:buscar')).toMatchObject({ fase: 'SIN_SERVIDOR', versionActual: '0.1.0' });
  });

  it('avisa una versión más nueva; con la misma, más vieja o sin publicar, está al día', async () => {
    expect(await datos('actualizaciones:buscar')).toMatchObject({ fase: 'AL_DIA', disponible: null });
    servidor.publicar('0.2.0', INSTALADOR);
    expect(await datos('actualizaciones:buscar')).toMatchObject({
      fase: 'DISPONIBLE',
      disponible: { version: '0.2.0', notas: 'Novedades de la 0.2.0', tamanoBytes: INSTALADOR.length },
    });
    servidor.publicar('0.1.0', INSTALADOR);
    expect(await datos('actualizaciones:buscar')).toMatchObject({ fase: 'AL_DIA' });
    servidor.publicar('0.0.9', INSTALADOR);
    expect(await datos('actualizaciones:buscar')).toMatchObject({ fase: 'AL_DIA' });
    expect(compararVersiones('0.10.0', '0.9.9')).toBe(1);
  });

  it('rechaza un manifiesto firmado con otra clave, alterado o de otro instalador', async () => {
    servidor.publicar('9.9.9', INSTALADOR, {}, generateKeyPairSync('ed25519').privateKey);
    expect(await llamar('actualizaciones:buscar')).toMatchObject({ ok: false, error: { codigo: 'ACTUALIZACION_INVALIDA' } });
    servidor.publicar('0.2.0', INSTALADOR);
    const original = JSON.parse(String(servidor.archivos.get('moderno-x64.json'))).manifiesto as string;
    const [p, cuerpo, firma] = original.split('.');
    const alterado = { ...JSON.parse(Buffer.from(cuerpo!, 'base64url').toString()), sha512: createHash('sha512').update('otro').digest('base64') };
    servidor.archivos.set('moderno-x64.json', JSON.stringify({ manifiesto: `${p}.${Buffer.from(JSON.stringify(alterado)).toString('base64url')}.${firma}` }));
    expect(await llamar('actualizaciones:buscar')).toMatchObject({ ok: false, error: { codigo: 'ACTUALIZACION_INVALIDA' } });
    servidor.publicar('0.2.0', INSTALADOR, { arch: 'ia32' });
    expect(await llamar('actualizaciones:buscar')).toMatchObject({ ok: false, error: { codigo: 'ACTUALIZACION_INVALIDA' } });
    expect(servidor.descargas).toBe(0);
  });

  it('la búsqueda de fondo sin Internet no molesta; la del botón avisa', async () => {
    servidor.enLinea = false;
    expect(await actualizaciones.buscar(true)).toMatchObject({ fase: 'SIN_BUSCAR', error: expect.stringContaining('Internet') });
    expect(await llamar('actualizaciones:buscar')).toMatchObject({ ok: false, error: { codigo: 'SIN_CONEXION' } });
  });
});

describe('descargar e instalar', () => {
  beforeEach(async () => {
    servidor.publicar('0.2.0', INSTALADOR);
    await datos('actualizaciones:buscar');
  });

  it('nada se descarga ni instala solo: el propietario descarga, se comprueba e instala con copia previa', async () => {
    expect(servidor.descargas).toBe(0);
    expect((await datos('actualizaciones:descargar')).fase).toBe('DESCARGANDO');
    const descargada = await esperarFase('DESCARGADA');
    expect(descargada.disponible?.version).toBe('0.2.0');
    expect(fs.existsSync(path.join(carpetaActualizaciones, 'Kiosquito-0.2.0-moderno-x64.exe'))).toBe(true);
    expect(ejecutados).toEqual([]);

    await datos('respaldos:configurar', { contrasena: 'copias-seguras-2026' });
    expect((await datos('actualizaciones:instalar')).fase).toBe('INSTALANDO');
    expect(ejecutados).toEqual([{ ruta: path.join(carpetaActualizaciones, 'Kiosquito-0.2.0-moderno-x64.exe'), argumentos: ARGUMENTOS_INSTALADOR }]);
    expect(db.prepare("SELECT tipo, estado FROM respaldos WHERE tipo = 'PREVIO_ACTUALIZACION'").get()).toEqual({ tipo: 'PREVIO_ACTUALIZACION', estado: 'OK' });
    expect(leerGuardado(carpetaActualizaciones).instalando).toMatchObject({ desde: '0.1.0', version: '0.2.0' });
    // Hasta que se cierre, no se registra nada (se perdería).
    expect(await llamar('categorias:crear', { nombre: 'X' })).toMatchObject({ ok: false, error: { codigo: 'ACTUALIZANDO' } });
    expect((await llamar('productos:listar')).ok).toBe(true);
  });

  it('sin copias configuradas, la copia previa es interna', async () => {
    await datos('actualizaciones:descargar');
    await esperarFase('DESCARGADA');
    await datos('actualizaciones:instalar');
    expect(fs.readdirSync(path.join(carpeta.ruta, 'respaldos-internos')).some((n) => n.startsWith('antes-de-actualizar-'))).toBe(true);
  });

  it('un archivo descargado distinto del publicado se descarta', async () => {
    servidor.archivos.set('Kiosquito-0.2.0-moderno-x64.exe', Buffer.alloc(INSTALADOR.length, 1));
    await datos('actualizaciones:descargar');
    const estado = await esperarFase('DISPONIBLE');
    expect(estado.error).toContain('no coincide');
    expect(fs.readdirSync(carpetaActualizaciones).filter((n) => n.endsWith('.exe') || n.endsWith('.part'))).toEqual([]);
  });

  it('si el instalador guardado cambió antes de instalar, no se ejecuta', async () => {
    await datos('actualizaciones:descargar');
    await esperarFase('DESCARGADA');
    fs.appendFileSync(path.join(carpetaActualizaciones, 'Kiosquito-0.2.0-moderno-x64.exe'), 'virus');
    expect(await llamar('actualizaciones:instalar')).toMatchObject({ ok: false, error: { codigo: 'ACTUALIZACION_INVALIDA' } });
    expect(ejecutados).toEqual([]);
    expect(fs.existsSync(path.join(carpetaActualizaciones, 'Kiosquito-0.2.0-moderno-x64.exe'))).toBe(false);
  });

  it('si no se puede hacer la copia previa, no se instala', async () => {
    await datos('actualizaciones:descargar');
    await esperarFase('DESCARGADA');
    await datos('respaldos:configurar', { contrasena: 'copias-seguras-2026' });
    const modulos = crearModulos(db, new ServicioSistema(db, { ...ENTORNO_PRUEBA, rutaBase: db.name }), sesion, {
      respaldos: { espacioLibre: async () => 1000 },
      actualizaciones: {
        carpeta: carpetaActualizaciones,
        versionActual: '0.1.0',
        variante: 'moderno',
        arch: 'x64',
        url: URL,
        claves: new ClavesPublicas([CLAVE_DESARROLLO_ACTUALIZACIONES]),
        transporte: servidor,
        espacioLibre: async () => libre,
        ejecutarInstalador: (ruta, argumentos) => ejecutados.push({ ruta, argumentos }),
      },
    });
    await expect(modulos.actualizaciones.instalar()).rejects.toMatchObject({ codigo: 'ACTUALIZACION_INVALIDA' });
    expect(ejecutados).toEqual([]);
    expect(modulos.actualizaciones.estado().fase).toBe('DESCARGADA');
  });

  it('controla el espacio antes de descargar', async () => {
    libre = 1000;
    expect(await llamar('actualizaciones:descargar')).toMatchObject({ ok: false, error: { codigo: 'ESPACIO_INSUFICIENTE' } });
  });

  it('una descarga terminada sigue disponible al reabrir', async () => {
    await datos('actualizaciones:descargar');
    await esperarFase('DESCARGADA');
    armar();
    expect(actualizaciones.estado()).toMatchObject({ fase: 'DESCARGADA', disponible: { version: '0.2.0' } });
  });
});

describe('al reiniciar después de instalar', () => {
  async function instalarVersion(version: string, desde: string): Promise<void> {
    servidor.publicar(version, Buffer.concat([INSTALADOR, Buffer.from(version)]));
    armar({ version: desde });
    await datos('actualizaciones:buscar');
    await datos('actualizaciones:descargar');
    await esperarFase('DESCARGADA');
    await datos('actualizaciones:instalar');
  }

  it('confirma la actualización, conserva el instalador anterior para volver sin Internet y limpia el resto', async () => {
    await instalarVersion('0.2.0', '0.1.0');
    expect(registrarInicio(carpetaActualizaciones, '0.2.0').ultimoResultado).toMatchObject({ tipo: 'ACTUALIZADA', desde: '0.1.0', hacia: '0.2.0' });
    // Primera actualización desde una instalación manual: no hay versión anterior guardada.
    expect(await instaladorParaVolver(carpetaActualizaciones, '0.2.0')).toBeNull();

    await instalarVersion('0.3.0', '0.2.0');
    fs.writeFileSync(path.join(carpetaActualizaciones, 'Kiosquito-0.0.1-viejo.exe'), 'viejo');
    fs.writeFileSync(path.join(carpetaActualizaciones, 'otro-programa.exe'), 'no es nuestro');
    registrarInicio(carpetaActualizaciones, '0.3.0');
    const volver = await instaladorParaVolver(carpetaActualizaciones, '0.3.0');
    expect(volver).toEqual({ version: '0.2.0', ruta: path.join(carpetaActualizaciones, 'Kiosquito-0.2.0-moderno-x64.exe') });
    expect(fs.readdirSync(carpetaActualizaciones).filter((n) => n.endsWith('.exe')).sort()).toEqual([
      'Kiosquito-0.2.0-moderno-x64.exe',
      'Kiosquito-0.3.0-moderno-x64.exe',
      'otro-programa.exe',
    ]);
    armar({ version: '0.3.0' });
    expect(await datos('actualizaciones:estado')).toMatchObject({ ultimoResultado: { tipo: 'ACTUALIZADA', hacia: '0.3.0' } });

    // Un instalador anterior alterado no se ofrece.
    fs.appendFileSync(volver!.ruta, 'x');
    expect(await instaladorParaVolver(carpetaActualizaciones, '0.3.0')).toBeNull();
  });

  it('si la versión no cambió, la instalación no terminó y se informa', async () => {
    await instalarVersion('0.2.0', '0.1.0');
    expect(registrarInicio(carpetaActualizaciones, '0.1.0').ultimoResultado).toMatchObject({ tipo: 'FALLIDA', desde: '0.1.0', hacia: '0.2.0' });
    armar({ version: '0.1.0' });
    // Sigue descargada para reintentar.
    expect(actualizaciones.estado()).toMatchObject({ fase: 'DESCARGADA', ultimoResultado: { tipo: 'FALLIDA' } });
  });
});

describe('migración 0008', () => {
  it('conserva el historial de copias y la regla de no borrarlo', async () => {
    const otra = abrirBase(path.join(carpeta.ruta, 'v7.db'));
    await migrar(otra, MIGRACIONES.slice(0, 7));
    otra.prepare("INSERT INTO respaldos (tipo, iniciado_en, estado, archivo) VALUES ('MANUAL', '2026-12-01T10:00:00Z', 'OK', 'a.kqb')").run();
    await migrar(otra, MIGRACIONES);
    expect(otra.prepare('SELECT tipo, archivo FROM respaldos').all()).toEqual([{ tipo: 'MANUAL', archivo: 'a.kqb' }]);
    expect(() => otra.prepare('DELETE FROM respaldos').run()).toThrow(/HISTORIAL_INMUTABLE/);
    otra.prepare("INSERT INTO respaldos (tipo, iniciado_en, estado) VALUES ('PREVIO_ACTUALIZACION', '2026-12-02T10:00:00Z', 'EN_CURSO')").run();
    otra.close();
  });
});
