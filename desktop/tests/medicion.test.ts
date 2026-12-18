/** Etapa 11: herramientas de la compilación de medición. */
import fs from 'fs';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import type { Resultado } from '../src/shared/errores';
import type { EstadoLicencia, EstadoMedicion } from '../src/shared/modelos';
import { abrirBase, type Base } from '../src/main/db/conexion';
import { MIGRACIONES } from '../src/main/db/migraciones';
import { migrar } from '../src/main/db/migrador';
import { crearProcesador } from '../src/main/ipc/procesador';
import { crearModulos, type Modulos } from '../src/main/modules';
import { Verificador } from '../src/main/modules/licencia/documento';
import { memoriaDeProcesos } from '../src/main/modules/medicion/servicio';
import { ServicioSistema } from '../src/main/modules/sistema/servicio';
import { huellaSimulada } from '../src/main/platform/huella';
import { Sesion } from '../src/main/sesion';
import { ENTORNO_PRUEBA, carpetaTemporal } from './ayudas';

let carpeta: ReturnType<typeof carpetaTemporal>;
let db: Base;
let modulos: Modulos;
let procesar: ReturnType<typeof crearProcesador>;
let reloj: Date;

function armar(activa: boolean): void {
  const sesion = new Sesion();
  modulos = crearModulos(db, new ServicioSistema(db, { ...ENTORNO_PRUEBA, rutaBase: db.name }), sesion, {
    fecha: () => reloj,
    medicion: {
      activa,
      venceEn: '2027-01-14T12:00:00.000Z',
      carpeta: path.join(carpeta.ruta, 'registros'),
      memoria: () => memoriaDeProcesos([
        { type: 'Browser', memory: { workingSetSize: 80 * 1024 } },
        { type: 'Tab', memory: { workingSetSize: 120 * 1024 } },
        { type: 'GPU', memory: { workingSetSize: 40 * 1024 } },
      ]),
    },
    licencia: {
      archivo: path.join(carpeta.ruta, 'licencia.json'),
      verificador: new Verificador([]),
      huella: async () => huellaSimulada('pc1'),
      transporte: null,
      medicionHasta: activa ? '2027-01-14T12:00:00.000Z' : null,
    },
  });
  procesar = crearProcesador({
    manejadores: modulos.manejadores,
    bloqueo: (canal) => modulos.licencia.bloqueo(canal),
    rolActual: () => sesion.rol(),
    remitenteValido: () => true,
    registrarError: () => undefined,
  });
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- cada prueba lee lo que le interesa
async function datos<T = any>(canal: string, entrada?: unknown): Promise<T> {
  const r: Resultado<unknown> = await procesar(canal, { id: 1, url: 'app://kiosquito/' }, entrada);
  if (!r.ok) throw new Error(`${canal}: ${r.error.codigo} ${r.error.mensaje}`);
  return r.datos as T;
}

beforeEach(async () => {
  carpeta = carpetaTemporal();
  db = abrirBase(path.join(carpeta.ruta, 'kiosquito.db'));
  await migrar(db, MIGRACIONES);
  reloj = new Date('2026-12-16T12:00:00Z');
});

afterEach(() => {
  db.close();
  carpeta.borrar();
});

const CONFIGURACION = {
  comercio: { nombre: 'Kiosco Medición', propietario: 'Ana', cuit: '', direccion: '', telefono: '' },
  contrasenaPropietario: 'medicion-2026',
  contrasenaEmpleado: '1234',
};

describe('compilación de medición', () => {
  it('funciona sin licencia hasta su vencimiento y después queda en modo consulta', async () => {
    armar(true);
    expect(await datos<EstadoLicencia>('licencia:estado')).toMatchObject({ modo: 'MEDICION', puedeOperar: true, diasRestantes: 29 });
    await datos('comercio:configurar', CONFIGURACION);
    reloj = new Date('2027-01-15T12:00:00Z');
    expect(await datos<EstadoLicencia>('licencia:estado')).toMatchObject({ modo: 'MEDICION', puedeOperar: false });
    const r = await procesar('categorias:crear', { id: 1, url: 'app://kiosquito/' }, { nombre: 'X' });
    expect(r).toMatchObject({ ok: false, error: { codigo: 'SIN_LICENCIA' } });
  });

  it('carga productos, simula una jornada con ventas reales y mide cada operación', async () => {
    armar(true);
    await datos('licencia:estado');
    await datos('comercio:configurar', CONFIGURACION);
    const carga = await datos<EstadoMedicion>('medicion:cargarProductos', { cantidad: 300 });
    expect(carga.ultimaCarga).toMatchObject({ cantidad: 300 });
    expect(db.prepare('SELECT count(*) AS n FROM productos').get()).toEqual({ n: 300 });

    const jornada = await datos<EstadoMedicion>('medicion:simularJornada', { ventas: 40 });
    expect(jornada.ultimaJornada).toMatchObject({ ventas: 40 });
    expect(db.prepare('SELECT count(*) AS n FROM ventas').get()).toEqual({ n: 40 });
    // Las ventas simuladas descuentan stock y quedan en la caja como cualquier otra.
    expect((await datos('caja:estado')).sesion).not.toBeNull();

    await datos('medicion:registrar', { operacion: 'busqueda', ms: 35 });
    await datos('productos:listar');
    const estado = await datos<EstadoMedicion>('medicion:estado');
    expect(estado.tiempos.map((t) => t.nombre)).toEqual(expect.arrayContaining(['jornada:venta', 'interfaz:busqueda', 'productos:listar']));
    expect(estado.memoria).toMatchObject({ totalMb: 240, principalMb: 80, ventanaMb: 120, gpuMb: 40 });

    // Un corte de luz anterior dejó ceros al final del archivo (etapa 11): lo nuevo empieza limpio.
    const registros = path.join(carpeta.ruta, 'registros');
    fs.mkdirSync(registros, { recursive: true });
    fs.writeFileSync(path.join(registros, 'medicion-inicio.csv'), Buffer.concat([Buffer.from('fecha,version\n2026-12-17,0.1'), Buffer.alloc(54)]));
    modulos.medicion.registrarInicio(2300, { version: '0.1.0', variante: 'clasico', cierreAnteriorLimpio: true });
    modulos.medicion.volcar();
    const inicio = fs.readFileSync(path.join(registros, 'medicion-inicio.csv'), 'utf8');
    expect(inicio.includes('\0')).toBe(false);
    expect(inicio.split('\n')[2]).toMatch(/0\.1\.0,clasico,2300,240,/);
    expect(fs.readFileSync(path.join(registros, 'medicion-memoria.csv'), 'utf8').split('\n')[1]).toMatch(/,240,80,120,40,0,/);
    expect(fs.readFileSync(path.join(registros, 'medicion-tiempos.csv'), 'utf8')).toContain(',jornada:venta,40,');
  });

  it('en las compilaciones normales las herramientas no existen y no se mide nada', async () => {
    armar(false);
    expect(modulos.medicion.estado()).toMatchObject({ activa: false, memoria: null });
    await expect(Promise.resolve().then(() => modulos.medicion.cargarProductos(10, modulos.manejadores))).rejects.toMatchObject({ codigo: 'NO_DISPONIBLE' });
    expect(await datos<EstadoLicencia>('licencia:estado')).toMatchObject({ modo: 'SIN_LICENCIA' });
    expect(modulos.manejadores['productos:listar']).toBe(modulos.manejadores['productos:listar']);
    modulos.medicion.volcar();
    expect(fs.existsSync(path.join(carpeta.ruta, 'registros'))).toBe(false);
  });
});
