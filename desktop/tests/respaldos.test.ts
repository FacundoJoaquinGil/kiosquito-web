/**
 * Etapa 8: copias de seguridad cifradas y restauración.
 * Formato y cifrado por separado; el resto a través del procesador IPC real con una base real.
 */
import { randomBytes } from 'crypto';
import fs from 'fs';
import path from 'path';
import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Resultado } from '../src/shared/errores';
import type { EstadoRespaldos, InfoCopia, Producto, RespaldoRegistrado } from '../src/shared/modelos';
import { abrirBase, type Base } from '../src/main/db/conexion';
import { MIGRACIONES } from '../src/main/db/migraciones';
import { migrar } from '../src/main/db/migrador';
import {
  aplicarRestauracionPendiente,
  revertirRestauracion,
  sufijos,
  verificarBaseRestaurada,
} from '../src/main/db/restauracion';
import { crearProcesador } from '../src/main/ipc/procesador';
import { crearModulos } from '../src/main/modules';
import { claveConPrivada, escribirCopia, leerCabecera, recorrerBloques, TAMANO_BLOQUE } from '../src/main/modules/respaldos/formato';
import { abrirLlavero, crearLlavero, generarClaveRecuperacion, normalizarClaveRecuperacion } from '../src/main/modules/respaldos/llavero';
import { registrarRestauracion, type ServicioRespaldos } from '../src/main/modules/respaldos/servicio';
import { ServicioSistema } from '../src/main/modules/sistema/servicio';
import { Sesion } from '../src/main/sesion';
import { ENTORNO_PRUEBA, carpetaTemporal } from './ayudas';

const ORIGEN = { id: 1, url: 'app://kiosquito/index.html' };
const CONTRASENA_COPIAS = 'copias-seguras-2026';
const GIB = 1024 ** 3;
const METADATOS = { creada: '2026-12-15T12:00:00.000Z', tipo: 'MANUAL' as const, comercio: 'Kiosco', versionApp: '0.1.0', versionEsquema: MIGRACIONES.length };

async function descifrar(ruta: string, credencial: string): Promise<Buffer | null> {
  const { cabecera } = await leerCabecera(ruta);
  const privada = await abrirLlavero(cabecera.llavero, credencial);
  if (!privada) return null;
  const partes: Buffer[] = [];
  await recorrerBloques(ruta, claveConPrivada(cabecera, privada), (parte) => {
    partes.push(Buffer.from(parte));
  });
  return Buffer.concat(partes);
}

describe('formato de copia cifrada', () => {
  let carpeta: ReturnType<typeof carpetaTemporal>;
  beforeEach(() => {
    carpeta = carpetaTemporal();
  });
  afterEach(() => carpeta.borrar());

  it('se abre con la contraseña o con la clave de recuperación, y con nada más', async () => {
    const { llavero, claveRecuperacion } = await crearLlavero(CONTRASENA_COPIAS);
    expect(claveRecuperacion).toMatch(/^([0-9A-HJKMNP-TV-Z]{4}-){6}[0-9A-HJKMNP-TV-Z]{4}$/);
    const datos = Buffer.concat([randomBytes(TAMANO_BLOQUE * 2), Buffer.from('fin')]);
    const ruta = path.join(carpeta.ruta, 'copia.kqb');
    const escrita = await escribirCopia(datos, llavero, METADATOS, ruta);
    expect(escrita.bytes).toBe(fs.statSync(ruta).size);
    expect(fs.existsSync(`${ruta}.part`)).toBe(false);

    expect((await descifrar(ruta, CONTRASENA_COPIAS))?.equals(datos)).toBe(true);
    // La clave se puede escribir en minúsculas, con espacios y confundiendo O con 0.
    const escrita2 = claveRecuperacion.toLowerCase().replace(/-/g, ' ').replace(/0/g, 'o');
    expect((await descifrar(ruta, escrita2))?.equals(datos)).toBe(true);
    expect(await descifrar(ruta, 'otra-contrasena-1')).toBeNull();
    expect(await descifrar(ruta, generarClaveRecuperacion())).toBeNull();
  });

  it('la clave de recuperación detecta un carácter mal copiado', () => {
    const clave = generarClaveRecuperacion();
    expect(normalizarClaveRecuperacion(clave)).not.toBeNull();
    const cambiada = (clave[0] === 'A' ? 'B' : 'A') + clave.slice(1);
    expect(normalizarClaveRecuperacion(cambiada)).toBeNull();
  });

  it('el archivo no contiene nada legible de la base ni las credenciales', async () => {
    const { llavero, claveRecuperacion } = await crearLlavero(CONTRASENA_COPIAS);
    const datos = Buffer.from('SQLite format 3\0'.padEnd(5000, 'Alfajor triple secreto '));
    const ruta = path.join(carpeta.ruta, 'copia.kqb');
    await escribirCopia(datos, llavero, METADATOS, ruta);
    const archivo = fs.readFileSync(ruta);
    for (const texto of ['SQLite format 3', 'Alfajor', CONTRASENA_COPIAS, claveRecuperacion, claveRecuperacion.replace(/-/g, '')]) {
      expect(archivo.includes(Buffer.from(texto))).toBe(false);
    }
  });

  it('una copia vacía también se escribe y se lee', async () => {
    const { llavero } = await crearLlavero(CONTRASENA_COPIAS);
    const ruta = path.join(carpeta.ruta, 'vacia.kqb');
    await escribirCopia(Buffer.alloc(0), llavero, METADATOS, ruta);
    expect((await descifrar(ruta, CONTRASENA_COPIAS))?.length).toBe(0);
  });

  describe('detecta copias alteradas', () => {
    let ruta: string;
    let original: Buffer;
    let inicioBloques: number;
    const largoBloque = 4 + TAMANO_BLOQUE + 16;

    beforeEach(async () => {
      const { llavero } = await crearLlavero(CONTRASENA_COPIAS);
      ruta = path.join(carpeta.ruta, 'copia.kqb');
      await escribirCopia(randomBytes(TAMANO_BLOQUE * 3), llavero, METADATOS, ruta);
      original = fs.readFileSync(ruta);
      inicioBloques = (await leerCabecera(ruta)).inicioBloques;
    });

    const rechaza = async () => expect(descifrar(ruta, CONTRASENA_COPIAS)).rejects.toMatchObject({ codigo: 'COPIA_INVALIDA' });

    it('un byte cambiado en un bloque', async () => {
      const alterada = Buffer.from(original);
      alterada[inicioBloques + largoBloque + 100]! ^= 1;
      fs.writeFileSync(ruta, alterada);
      await rechaza();
    });

    it('el último bloque cortado', async () => {
      fs.writeFileSync(ruta, original.subarray(0, inicioBloques + largoBloque * 2));
      await rechaza();
    });

    it('bloques en otro orden', async () => {
      const a = original.subarray(inicioBloques, inicioBloques + largoBloque);
      const b = original.subarray(inicioBloques + largoBloque, inicioBloques + largoBloque * 2);
      fs.writeFileSync(ruta, Buffer.concat([original.subarray(0, inicioBloques), b, a, original.subarray(inicioBloques + largoBloque * 2)]));
      await rechaza();
    });

    it('la cabecera cambiada (fecha falsificada)', async () => {
      const texto = original.toString('latin1').replace('2026-12-15T12', '2025-12-15T12');
      fs.writeFileSync(ruta, Buffer.from(texto, 'latin1'));
      await rechaza();
    });

    it('bytes de más al final', async () => {
      fs.writeFileSync(ruta, Buffer.concat([original, Buffer.from('basura')]));
      await rechaza();
    });

    it('un archivo que no es una copia', async () => {
      fs.writeFileSync(ruta, 'hola');
      await expect(leerCabecera(ruta)).rejects.toMatchObject({ codigo: 'COPIA_INVALIDA' });
    });
  });
});

describe('copias y restauración desde la aplicación', () => {
  let carpeta: ReturnType<typeof carpetaTemporal>;
  let db: Base;
  let rutaBase: string;
  let destino: string;
  let sesion: Sesion;
  let respaldos: ServicioRespaldos;
  let procesar: ReturnType<typeof crearProcesador>;
  let reloj: Date;
  let libre: (ruta: string) => number | null;
  let archivoElegido: string | null;
  let reinicios: number;

  async function llamar(canal: string, entrada?: unknown): Promise<Resultado<unknown>> {
    return procesar(canal, ORIGEN, entrada);
  }

  async function datos<T>(canal: string, entrada?: unknown): Promise<T> {
    const resultado = await llamar(canal, entrada);
    if (!resultado.ok) throw new Error(`${canal}: ${resultado.error.codigo} ${resultado.error.mensaje}`);
    return resultado.datos as T;
  }

  function armar(base: Base): void {
    sesion = new Sesion();
    const sistema = new ServicioSistema(base, { ...ENTORNO_PRUEBA, rutaBase });
    const modulos = crearModulos(base, sistema, sesion, {
      fecha: () => reloj,
      respaldos: {
        espacioLibre: async (ruta) => libre(ruta),
        elegirCarpeta: async () => destino,
        elegirArchivo: async () => archivoElegido,
        reiniciar: () => {
          reinicios++;
        },
      },
    });
    respaldos = modulos.respaldos;
    procesar = crearProcesador({
      manejadores: modulos.manejadores,
      bloqueo: (canal) => modulos.respaldos.bloqueo(canal),
      antesDelBloqueo: (canal) => modulos.respaldos.antesDelBloqueo(canal),
      rolActual: () => sesion.rol(),
      remitenteValido: () => true,
      registrarError: () => undefined,
    });
  }

  async function crearProducto(nombre: string): Promise<Producto> {
    return datos<Producto>('productos:crear', {
      nombre,
      codigo: '',
      descripcion: '',
      categoriaId: null,
      unidadVenta: 'UNIDAD',
      precioCentavos: 100000,
      stockMinimoMilesimas: null,
      stockInicialMilesimas: 5000,
    });
  }

  async function nombresDeProductos(): Promise<string[]> {
    return (await datos<Producto[]>('productos:listar')).map((p) => p.nombre).sort();
  }

  /** Lo que hace el proceso principal al reiniciarse. */
  async function reiniciar(): Promise<ReturnType<typeof aplicarRestauracionPendiente>> {
    db.close();
    const aplicada = aplicarRestauracionPendiente(rutaBase, path.join(carpeta.ruta, 'respaldos-internos'));
    db = abrirBase(rutaBase);
    await migrar(db, MIGRACIONES);
    if (aplicada) registrarRestauracion(db, aplicada);
    armar(db);
    return aplicada;
  }

  beforeEach(async () => {
    carpeta = carpetaTemporal();
    rutaBase = path.join(carpeta.ruta, 'kiosquito.db');
    destino = path.join(carpeta.ruta, 'pendrive');
    fs.mkdirSync(destino);
    reloj = new Date('2026-12-15T12:00:00Z');
    libre = () => 50 * GIB;
    archivoElegido = null;
    reinicios = 0;
    db = abrirBase(rutaBase);
    await migrar(db, MIGRACIONES);
    armar(db);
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

  const copias = (dir: string) => (fs.existsSync(dir) ? fs.readdirSync(dir).filter((n) => n.endsWith('.kqb')).sort() : []);

  it('sin configurar no se puede copiar; al configurar se muestra la clave una sola vez', async () => {
    expect(await datos<EstadoRespaldos>('respaldos:estado')).toMatchObject({ configurado: false, ultimas: [] });
    expect(await llamar('respaldos:crear')).toMatchObject({ ok: false, error: { codigo: 'RESPALDO_NO_CONFIGURADO' } });
    expect(await llamar('respaldos:configurar', { contrasena: 'corta' })).toMatchObject({ ok: false, error: { codigo: 'ENTRADA_INVALIDA' } });

    const { claveRecuperacion } = await datos<{ claveRecuperacion: string }>('respaldos:configurar', { contrasena: CONTRASENA_COPIAS });
    expect(normalizarClaveRecuperacion(claveRecuperacion)).not.toBeNull();
    expect(await llamar('respaldos:configurar', { contrasena: CONTRASENA_COPIAS })).toMatchObject({ ok: false, error: { codigo: 'YA_CONFIGURADO' } });

    // En la base no queda la contraseña ni la clave, ni siquiera como hash.
    const guardado = JSON.stringify(db.prepare('SELECT * FROM config_respaldos').all());
    expect(guardado).not.toContain(CONTRASENA_COPIAS);
    expect(guardado).not.toContain(claveRecuperacion.replace(/-/g, ''));
    expect(await datos<EstadoRespaldos>('respaldos:estado')).toMatchObject({ configurado: true, automatico: true, carpeta: null });
  });

  it('copia manual: en esta PC sin carpeta elegida y en el pendrive con carpeta', async () => {
    await datos('respaldos:configurar', { contrasena: CONTRASENA_COPIAS });
    await crearProducto('Alfajor triple');

    const local = await datos<RespaldoRegistrado>('respaldos:crear');
    expect(local).toMatchObject({ tipo: 'MANUAL', estado: 'OK', carpeta: path.join(carpeta.ruta, 'copias') });
    expect(local.archivo).toMatch(/^kiosquito_kiosco-el-sol_2026-12-15_\d{2}-00-00_manual\.kqb$/);
    const archivo = fs.readFileSync(path.join(local.carpeta!, local.archivo!));
    expect(archivo.includes(Buffer.from('SQLite format 3'))).toBe(false);
    expect(archivo.includes(Buffer.from('Alfajor triple'))).toBe(false);

    expect(await datos<EstadoRespaldos | null>('respaldos:elegirCarpeta')).toMatchObject({ carpeta: destino, carpetaDisponible: true });
    reloj = new Date(reloj.getTime() + 60_000);
    const externa = await datos<RespaldoRegistrado>('respaldos:crear');
    expect(externa).toMatchObject({ estado: 'OK', carpeta: destino });
    expect(copias(destino)).toEqual([externa.archivo]);

    // Lo que quedó en el pendrive es exactamente la base.
    const base = await descifrar(path.join(destino, externa.archivo!), CONTRASENA_COPIAS);
    const rutaCopia = path.join(carpeta.ruta, 'descifrada.db');
    fs.writeFileSync(rutaCopia, base!);
    const copiaDb = new Database(rutaCopia, { readonly: true });
    expect(copiaDb.prepare('SELECT nombre FROM productos').all()).toEqual([{ nombre: 'Alfajor triple' }]);
    copiaDb.close();
  });

  it('el pendrive entero como destino ("E:\\"): no se intenta crear la raíz de la unidad (etapa 11)', async () => {
    await datos('respaldos:configurar', { contrasena: CONTRASENA_COPIAS });
    await datos('respaldos:elegirCarpeta');
    // Node 16 en Windows: mkdir recursivo sobre la raíz de una unidad falla con EPERM aunque exista.
    const mkdir = fs.mkdirSync;
    const espia = vi.spyOn(fs, 'mkdirSync').mockImplementation(((ruta: fs.PathLike, opciones?: fs.MakeDirectoryOptions) => {
      if (path.resolve(String(ruta)) === path.resolve(destino)) throw Object.assign(new Error(`EPERM: operation not permitted, mkdir '${destino}'`), { code: 'EPERM' });
      return mkdir(ruta, opciones);
    }) as typeof fs.mkdirSync);
    try {
      const copia = await datos<RespaldoRegistrado>('respaldos:crear');
      expect(copia).toMatchObject({ estado: 'OK', carpeta: destino });
      expect(copias(destino)).toEqual([copia.archivo]);
    } finally {
      espia.mockRestore();
    }
  });

  it('con el pendrive desconectado la copia queda pendiente y se pasa sola al conectarlo', async () => {
    await datos('respaldos:configurar', { contrasena: CONTRASENA_COPIAS });
    await datos('respaldos:elegirCarpeta');
    fs.renameSync(destino, `${destino}-afuera`);

    const pendiente = await datos<RespaldoRegistrado>('respaldos:crear');
    expect(pendiente).toMatchObject({ estado: 'PENDIENTE', carpeta: path.join(carpeta.ruta, 'copias', 'pendientes') });
    expect(await datos<EstadoRespaldos>('respaldos:estado')).toMatchObject({ pendientes: 1, carpetaDisponible: false });
    expect(await respaldos.pasarPendientes()).toBe(0);

    fs.renameSync(`${destino}-afuera`, destino);
    await respaldos.tarea();
    expect(copias(destino)).toEqual([pendiente.archivo]);
    expect(copias(path.join(carpeta.ruta, 'copias', 'pendientes'))).toEqual([]);
    const estado = await datos<EstadoRespaldos>('respaldos:estado');
    expect(estado.pendientes).toBe(0);
    expect(estado.ultimas[0]).toMatchObject({ id: pendiente.id, estado: 'OK', carpeta: destino });
    expect(await descifrar(path.join(destino, pendiente.archivo!), CONTRASENA_COPIAS)).not.toBeNull();
  });

  it('al conectar el pendrive, mirar el estado alcanza para que las pendientes pasen (etapa 11)', async () => {
    await datos('respaldos:configurar', { contrasena: CONTRASENA_COPIAS });
    await datos('respaldos:elegirCarpeta');
    fs.renameSync(destino, `${destino}-afuera`);
    const pendiente = await datos<RespaldoRegistrado>('respaldos:crear');
    fs.renameSync(`${destino}-afuera`, destino);

    // Sin la tarea de cada 5 minutos: la consulta del estado dispara el paso en segundo plano.
    expect(await datos<EstadoRespaldos>('respaldos:estado')).toMatchObject({ pendientes: 1, carpetaDisponible: true });
    let estado = await datos<EstadoRespaldos>('respaldos:estado');
    for (let intento = 0; intento < 50 && estado.pendientes > 0; intento++) {
      await new Promise((r) => setTimeout(r, 40));
      estado = await datos<EstadoRespaldos>('respaldos:estado');
    }
    expect(estado.pendientes).toBe(0);
    expect(copias(destino)).toEqual([pendiente.archivo]);
  });

  it('si el pendrive no tiene lugar, la copia queda pendiente en esta PC', async () => {
    await datos('respaldos:configurar', { contrasena: CONTRASENA_COPIAS });
    await datos('respaldos:elegirCarpeta');
    libre = (ruta) => (ruta.startsWith(destino) ? 1000 : 50 * GIB);
    expect(await datos<RespaldoRegistrado>('respaldos:crear')).toMatchObject({ estado: 'PENDIENTE' });
    expect(copias(destino)).toEqual([]);
  });

  it('sin espacio en ningún lado, falla sin dejar archivos y queda en el historial', async () => {
    await datos('respaldos:configurar', { contrasena: CONTRASENA_COPIAS });
    libre = () => 1000;
    expect(await llamar('respaldos:crear')).toMatchObject({ ok: false, error: { codigo: 'ESPACIO_INSUFICIENTE' } });
    expect(copias(path.join(carpeta.ruta, 'copias'))).toEqual([]);
    expect((await datos<EstadoRespaldos>('respaldos:estado')).ultimas[0]).toMatchObject({ estado: 'ERROR' });
  });

  it('automáticas: una por día, al cerrar la caja y se conservan las últimas 7; las manuales no se tocan', async () => {
    await datos('respaldos:configurar', { contrasena: CONTRASENA_COPIAS });
    await datos('respaldos:elegirCarpeta');
    const manual = await datos<RespaldoRegistrado>('respaldos:crear');

    // Recién hecha la manual, no corresponde otra automática.
    expect(await respaldos.automatica()).toBeNull();
    for (let dia = 1; dia <= 9; dia++) {
      reloj = new Date(reloj.getTime() + 25 * 60 * 60 * 1000);
      expect(await respaldos.automatica()).toMatchObject({ tipo: 'AUTOMATICO', estado: 'OK' });
      expect(await respaldos.automatica()).toBeNull();
    }
    const enPendrive = copias(destino);
    expect(enPendrive.filter((n) => n.includes('_automatica'))).toHaveLength(7);
    expect(enPendrive).toContain(manual.archivo);
    expect(db.prepare("SELECT count(*) AS n FROM respaldos WHERE estado = 'ROTADO'").get()).toEqual({ n: 2 });

    // Al cerrar la caja: copia si la última tiene más de una hora.
    await datos('caja:abrir', { montoInicialCentavos: 0, nota: '' });
    reloj = new Date(reloj.getTime() + 2 * 60 * 60 * 1000);
    await datos('caja:cerrar', { contadoCentavos: 0, nota: '' });
    await new Promise((r) => setTimeout(r, 300));
    expect(db.prepare("SELECT count(*) AS n FROM respaldos WHERE tipo = 'AUTOMATICO'").get()).toEqual({ n: 10 });

    // Desactivadas, no se hacen.
    await datos('respaldos:ajustar', { automatico: false });
    reloj = new Date(reloj.getTime() + 3 * 24 * 60 * 60 * 1000);
    expect(await respaldos.automatica()).toBeNull();
  });

  it('al iniciar limpia archivos a medias y marca como interrumpida una copia cortada', async () => {
    await datos('respaldos:configurar', { contrasena: CONTRASENA_COPIAS });
    await datos('respaldos:elegirCarpeta');
    fs.writeFileSync(path.join(destino, 'kiosquito_x_manual.kqb.part'), 'a medias');
    fs.writeFileSync(path.join(destino, 'otro-archivo.part'), 'no es nuestro');
    db.prepare("INSERT INTO respaldos (tipo, iniciado_en, estado) VALUES ('MANUAL', '2026-12-15T11:00:00Z', 'EN_CURSO')").run();
    respaldos.alIniciar();
    expect(fs.readdirSync(destino)).toEqual(['otro-archivo.part']);
    expect((await datos<EstadoRespaldos>('respaldos:estado')).ultimas[0]).toMatchObject({ estado: 'ERROR' });
  });

  it('cambiar la contraseña o la clave: cada copia se abre con las credenciales de su momento', async () => {
    const { claveRecuperacion } = await datos<{ claveRecuperacion: string }>('respaldos:configurar', { contrasena: CONTRASENA_COPIAS });
    const vieja = await datos<RespaldoRegistrado>('respaldos:crear');

    expect(await llamar('respaldos:cambiarContrasena', { credencial: 'equivocada-1', nueva: 'nueva-clave-copias' })).toMatchObject({
      ok: false,
      error: { codigo: 'CREDENCIALES_INVALIDAS' },
    });
    // Con la clave de recuperación también se puede cambiar (si se olvidó la contraseña).
    await datos('respaldos:cambiarContrasena', { credencial: claveRecuperacion, nueva: 'nueva-clave-copias' });
    reloj = new Date(reloj.getTime() + 60_000);
    const nueva = await datos<RespaldoRegistrado>('respaldos:crear');
    const rutaVieja = path.join(vieja.carpeta!, vieja.archivo!);
    const rutaNueva = path.join(nueva.carpeta!, nueva.archivo!);
    expect(await descifrar(rutaVieja, CONTRASENA_COPIAS)).not.toBeNull();
    expect(await descifrar(rutaNueva, CONTRASENA_COPIAS)).toBeNull();
    expect(await descifrar(rutaNueva, 'nueva-clave-copias')).not.toBeNull();
    expect(await descifrar(rutaNueva, claveRecuperacion)).not.toBeNull();

    const { claveRecuperacion: otraClave } = await datos<{ claveRecuperacion: string }>('respaldos:nuevaClave', { contrasena: 'nueva-clave-copias' });
    reloj = new Date(reloj.getTime() + 60_000);
    const ultima = await datos<RespaldoRegistrado>('respaldos:crear');
    const rutaUltima = path.join(ultima.carpeta!, ultima.archivo!);
    expect(await descifrar(rutaUltima, otraClave)).not.toBeNull();
    expect(await descifrar(rutaUltima, claveRecuperacion)).toBeNull();
    expect(await descifrar(rutaVieja, claveRecuperacion)).not.toBeNull();
  });

  it('restaurar: con la credencial correcta, copia previa, reinicio y los datos de la copia', async () => {
    await datos('respaldos:configurar', { contrasena: CONTRASENA_COPIAS });
    await datos('respaldos:elegirCarpeta');
    await crearProducto('Alfajor triple');
    const copia = await datos<RespaldoRegistrado>('respaldos:crear');
    await crearProducto('Queso cremoso');
    archivoElegido = path.join(destino, copia.archivo!);

    expect(await llamar('respaldos:restaurar', { credencial: CONTRASENA_COPIAS })).toMatchObject({ ok: false, error: { codigo: 'SIN_ARCHIVO' } });
    const info = await datos<InfoCopia>('respaldos:elegirArchivo');
    expect(info).toMatchObject({ archivo: copia.archivo, comercio: 'Kiosco El Sol', tipo: 'MANUAL', versionEsquema: MIGRACIONES.length });
    expect(await llamar('respaldos:restaurar', { credencial: 'no-es-esta-clave' })).toMatchObject({
      ok: false,
      error: { codigo: 'CREDENCIALES_INVALIDAS' },
    });
    expect(reinicios).toBe(0);

    expect(await datos('respaldos:restaurar', { credencial: CONTRASENA_COPIAS })).toEqual({ reinicio: true });
    expect(reinicios).toBe(1);
    expect(fs.existsSync(rutaBase + sufijos.lista)).toBe(true);
    expect(fs.existsSync(rutaBase + sufijos.preparando)).toBe(false);
    // Antes de reemplazar nada, quedó una copia cifrada de los datos actuales.
    expect(copias(destino).some((n) => n.includes('_antes-de-restaurar'))).toBe(true);
    // Hasta reiniciar no se registra nada nuevo (se perdería).
    expect(await llamar('productos:crear', { nombre: 'X', codigo: '', descripcion: '', categoriaId: null, unidadVenta: 'UNIDAD', precioCentavos: 1, stockMinimoMilesimas: null, stockInicialMilesimas: 0 })).toMatchObject({
      ok: false,
      error: { codigo: 'RESPALDO_EN_CURSO' },
    });
    expect(await nombresDeProductos()).toEqual(['Alfajor triple', 'Queso cremoso']);

    const aplicada = await reiniciar();
    expect(aplicada).toMatchObject({ archivo: copia.archivo });
    expect(fs.existsSync(rutaBase + sufijos.anterior)).toBe(true);
    await datos('acceso:iniciarSesion', { rol: 'OWNER', contrasena: 'mostrador-2026' });
    expect(await nombresDeProductos()).toEqual(['Alfajor triple']);
    expect((await datos<EstadoRespaldos>('respaldos:estado')).restauracion).toMatchObject({ archivo: copia.archivo });
    expect(db.prepare("SELECT valor FROM app_meta WHERE clave = 'cierre_limpio'").get()).toEqual({ valor: '1' });

    // Y la copia "antes de restaurar" devuelve los datos como estaban.
    const previa = copias(destino).find((n) => n.includes('_antes-de-restaurar'))!;
    archivoElegido = path.join(destino, previa);
    await datos('respaldos:elegirArchivo');
    await datos('respaldos:restaurar', { credencial: CONTRASENA_COPIAS });
    await reiniciar();
    await datos('acceso:iniciarSesion', { rol: 'OWNER', contrasena: 'mostrador-2026' });
    expect(await nombresDeProductos()).toEqual(['Alfajor triple', 'Queso cremoso']);
    // La ".prev" de la primera restauración no se borró: se movió a las copias internas.
    expect(fs.readdirSync(path.join(carpeta.ruta, 'respaldos-internos')).some((n) => n.startsWith('anterior-'))).toBe(true);
  });

  it('restaurar en una instalación nueva, sin configurar, con la clave de recuperación', async () => {
    const { claveRecuperacion } = await datos<{ claveRecuperacion: string }>('respaldos:configurar', { contrasena: CONTRASENA_COPIAS });
    await crearProducto('Alfajor triple');
    const copia = await datos<RespaldoRegistrado>('respaldos:crear');
    const enPendrive = path.join(destino, copia.archivo!);
    fs.copyFileSync(path.join(copia.carpeta!, copia.archivo!), enPendrive);

    // Otra PC: base vacía, sin comercio ni sesión.
    db.close();
    for (const extra of ['', '-wal', '-shm']) fs.rmSync(rutaBase + extra, { force: true });
    db = abrirBase(rutaBase);
    await migrar(db, MIGRACIONES);
    armar(db);
    archivoElegido = enPendrive;
    expect(await datos('respaldos:elegirArchivo')).toMatchObject({ comercio: 'Kiosco El Sol' });
    await datos('respaldos:restaurar', { credencial: claveRecuperacion });
    await reiniciar();
    expect(await datos('comercio:estado')).toEqual({ configurado: true });
    await datos('acceso:iniciarSesion', { rol: 'OWNER', contrasena: 'mostrador-2026' });
    expect(await nombresDeProductos()).toEqual(['Alfajor triple']);
  });

  it('frena los intentos de adivinar la contraseña de una copia', async () => {
    await datos('respaldos:configurar', { contrasena: CONTRASENA_COPIAS });
    const copia = await datos<RespaldoRegistrado>('respaldos:crear');
    archivoElegido = path.join(copia.carpeta!, copia.archivo!);
    await datos('respaldos:elegirArchivo');
    for (let i = 0; i < 5; i++) await llamar('respaldos:restaurar', { credencial: `intento-${i}-xx` });
    expect(await llamar('respaldos:restaurar', { credencial: CONTRASENA_COPIAS })).toMatchObject({
      ok: false,
      error: { codigo: 'DEMASIADOS_INTENTOS' },
    });
  });

  it('rechaza una copia hecha con una versión más nueva del programa', async () => {
    const { llavero } = await crearLlavero(CONTRASENA_COPIAS);
    archivoElegido = path.join(destino, 'futura.kqb');
    await escribirCopia(db.serialize(), llavero, { ...METADATOS, versionEsquema: MIGRACIONES.length + 1 }, archivoElegido);
    await datos('respaldos:elegirArchivo');
    expect(await llamar('respaldos:restaurar', { credencial: CONTRASENA_COPIAS })).toMatchObject({
      ok: false,
      error: { codigo: 'BASE_MAS_NUEVA' },
    });
  });

  it('rechaza una copia bien cifrada que adentro no tiene una base de Kiosquito', async () => {
    const { llavero } = await crearLlavero(CONTRASENA_COPIAS);
    const ajena = new Database(':memory:');
    ajena.exec('CREATE TABLE clientes (nombre TEXT)');
    archivoElegido = path.join(destino, 'ajena.kqb');
    await escribirCopia(ajena.serialize(), llavero, METADATOS, archivoElegido);
    ajena.close();
    await datos('respaldos:elegirArchivo');
    expect(await llamar('respaldos:restaurar', { credencial: CONTRASENA_COPIAS })).toMatchObject({
      ok: false,
      error: { codigo: 'COPIA_INVALIDA' },
    });
    expect(fs.existsSync(rutaBase + sufijos.lista)).toBe(false);
    expect(fs.existsSync(rutaBase + sufijos.preparando)).toBe(false);
    expect(reinicios).toBe(0);
  });

  it('si la base restaurada no abre, vuelven los datos anteriores', async () => {
    await crearProducto('Alfajor triple');
    db.close();
    fs.writeFileSync(rutaBase + sufijos.lista, 'esto no es una base');
    const internas = path.join(carpeta.ruta, 'respaldos-internos');
    aplicarRestauracionPendiente(rutaBase, internas);
    expect(() => abrirBase(rutaBase)).toThrow();
    revertirRestauracion(rutaBase, internas);
    db = abrirBase(rutaBase);
    armar(db);
    await datos('acceso:iniciarSesion', { rol: 'OWNER', contrasena: 'mostrador-2026' });
    expect(await nombresDeProductos()).toEqual(['Alfajor triple']);
    expect(fs.readdirSync(internas).some((n) => n.startsWith('restauracion-fallida-'))).toBe(true);
  });

  it('verificarBaseRestaurada acepta la base real y rechaza una dañada', () => {
    const copia = path.join(carpeta.ruta, 'copia.db');
    fs.writeFileSync(copia, db.serialize());
    expect(() => verificarBaseRestaurada(copia, MIGRACIONES.length)).not.toThrow();
    expect(() => verificarBaseRestaurada(copia, MIGRACIONES.length - 1)).toThrow(/más nueva/);
    const bytes = fs.readFileSync(copia);
    bytes.fill(0xff, 4096 * 2, 4096 * 3);
    fs.writeFileSync(copia, bytes);
    expect(() => verificarBaseRestaurada(copia, MIGRACIONES.length)).toThrow();
  });

  it('con el disco casi lleno se rechazan las operaciones nuevas, no las consultas ni las copias', async () => {
    await datos('respaldos:configurar', { contrasena: CONTRASENA_COPIAS });
    await datos('respaldos:elegirCarpeta');
    libre = (ruta) => (ruta.startsWith(destino) ? 50 * GIB : 50 * 1024 * 1024);
    expect(await datos('sistema:disco')).toMatchObject({ nivel: 'CRITICO' });
    expect(await llamar('productos:crear', { nombre: 'X', codigo: '', descripcion: '', categoriaId: null, unidadVenta: 'UNIDAD', precioCentavos: 1, stockMinimoMilesimas: null, stockInicialMilesimas: 0 })).toMatchObject({
      ok: false,
      error: { codigo: 'DISCO_LLENO' },
    });
    expect((await llamar('productos:listar')).ok).toBe(true);
    expect(await datos<RespaldoRegistrado>('respaldos:crear')).toMatchObject({ estado: 'OK', carpeta: destino });

    libre = (ruta) => (ruta.startsWith(destino) ? 50 * GIB : 500 * 1024 * 1024);
    expect(await respaldos.disco(true)).toMatchObject({ nivel: 'BAJO' });
    expect((await crearProducto('Alfajor')).nombre).toBe('Alfajor');
    libre = () => null;
    expect(await respaldos.disco(true)).toMatchObject({ nivel: 'DESCONOCIDO' });
  });

  it('al liberar espacio, la operación siguiente pasa sin esperar al control periódico', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      libre = () => 10 * 1024 * 1024;
      expect(await respaldos.disco(true)).toMatchObject({ nivel: 'CRITICO' });
      libre = () => 50 * GIB;
      // Recién medido: no se vuelve a medir enseguida.
      expect(await llamar('categorias:crear', { nombre: 'Golosinas' })).toMatchObject({ ok: false, error: { codigo: 'DISCO_LLENO' } });
      vi.advanceTimersByTime(3_100);
      expect((await llamar('categorias:crear', { nombre: 'Golosinas' })).ok).toBe(true);
      expect(await datos('sistema:disco')).toMatchObject({ nivel: 'OK' });
    } finally {
      vi.useRealTimers();
    }
  });
});
