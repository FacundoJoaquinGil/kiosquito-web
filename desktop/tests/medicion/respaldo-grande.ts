/**
 * Medición de la etapa 8: copia y restauración de una base de varios años.
 *
 *   node scripts/medir-respaldo.mjs [años=3] [ventasPorDia=300]
 *
 * Genera la base con los servicios reales (caja diaria, ventas de 1 a 4 productos, algunas
 * devoluciones) y mide tamaño, tiempos y memoria de la copia cifrada y de su descifrado.
 * Para generar rápido usa synchronous=OFF solo en esta base de medición.
 */
import fs from 'fs';
import os from 'os';
import path from 'path';

import { abrirBase } from '../../src/main/db/conexion';
import { MIGRACIONES } from '../../src/main/db/migraciones';
import { migrar } from '../../src/main/db/migrador';
import { crearProcesador } from '../../src/main/ipc/procesador';
import { crearModulos } from '../../src/main/modules';
import { claveConPrivada, leerCabecera, recorrerBloques } from '../../src/main/modules/respaldos/formato';
import { abrirLlavero } from '../../src/main/modules/respaldos/llavero';
import { ServicioSistema } from '../../src/main/modules/sistema/servicio';
import { Sesion } from '../../src/main/sesion';

// node medir-respaldo.cjs generar <carpeta> <años> <ventasPorDia> | medir <carpeta>
const modo = process.argv[2];
const carpetaArg = process.argv[3]!;
const anios = Number(process.argv[4] ?? 3);
const ventasPorDia = Number(process.argv[5] ?? 300);
const MB = 1024 * 1024;

async function principal(): Promise<void> {
  const carpeta = carpetaArg;
  const ruta = path.join(carpeta, 'kiosquito.db');
  const generar = modo === 'generar';
  if (generar) {
    fs.rmSync(carpeta, { recursive: true, force: true });
    fs.mkdirSync(carpeta, { recursive: true });
  }
  const db = abrirBase(ruta);
  await migrar(db, MIGRACIONES);
  if (generar) db.pragma('synchronous = OFF');
  let reloj = new Date('2024-01-01T11:00:00Z');
  const sesion = new Sesion();
  const sistema = new ServicioSistema(db, {
    version: 'medicion',
    variante: 'moderno',
    rutaBase: ruta,
    inicioProceso: Date.now(),
    plataforma: { sistema: os.type(), release: os.release(), arquitectura: process.arch, memoriaTotalMb: 0 },
    versiones: { electron: process.versions.electron ?? '', chrome: '', node: process.versions.node },
  });
  const pendrive = path.join(carpeta, 'pendrive');
  fs.mkdirSync(pendrive, { recursive: true });
  const modulos = crearModulos(db, sistema, sesion, {
    fecha: () => reloj,
    respaldos: { elegirCarpeta: async () => pendrive, reiniciar: () => undefined },
  });
  const procesar = crearProcesador({
    manejadores: modulos.manejadores,
    rolActual: () => sesion.rol(),
    remitenteValido: () => true,
    registrarError: (m, d) => console.error(m, d),
  });
  const o = { id: 1, url: 'app://kiosquito/' };
  const llamar = async (canal: string, entrada?: unknown) => {
    const r = await procesar(canal, o, entrada);
    if (!r.ok) throw new Error(`${canal}: ${r.error.mensaje}`);
    return r.datos as never;
  };

  if (!generar) return medirCopia(db, ruta, carpeta, pendrive, llamar);

  await llamar('comercio:configurar', {
    comercio: { nombre: 'Kiosco Medición', propietario: 'Ana', cuit: '', direccion: '', telefono: '' },
    contrasenaPropietario: 'propietario-123',
    contrasenaEmpleado: '4321',
  });
  const productos: { id: number; precio: number; kg: boolean }[] = [];
  for (let i = 0; i < 400; i++) {
    const kg = i % 10 === 0;
    const precio = 50000 + ((i * 7919) % 400000);
    const p = (await llamar('productos:crear', {
      nombre: `Producto de prueba número ${i}`,
      codigo: `779${String(1000000000 + i)}`,
      descripcion: '',
      categoriaId: null,
      unidadVenta: kg ? 'KG' : 'UNIDAD',
      precioCentavos: precio,
      stockMinimoMilesimas: null,
      stockInicialMilesimas: 90_000_000_000,
    })) as { id: number };
    productos.push({ id: p.id, precio, kg });
  }

  const inicio = Date.now();
  let ventas = 0;
  const dias = Math.round(anios * 365);
  for (let dia = 0; dia < dias; dia++) {
    reloj = new Date(Date.UTC(2024, 0, 1 + dia, 11));
    await llamar('caja:abrir', { montoInicialCentavos: 2000000, nota: '' });
    for (let v = 0; v < ventasPorDia; v++) {
      reloj = new Date(reloj.getTime() + 90_000);
      const items = [];
      let total = 0;
      for (let k = 0; k < 1 + (v % 4); k++) {
        const p = productos[(v * 31 + k * 17 + dia) % productos.length]!;
        const cantidad = p.kg ? 250 : 1000 * (1 + (k % 2));
        items.push({ productoId: p.id, cantidadMilesimas: cantidad });
        total += Math.round((p.precio * cantidad) / 1000);
      }
      const venta = (await llamar('ventas:registrar', {
        claveIdempotencia: `medicion-${dia}-${v}`,
        items,
        metodoPago: v % 3 === 0 ? 'TARJETA' : 'EFECTIVO',
        pagaConCentavos: null,
        totalEsperadoCentavos: total,
      })) as { id: number };
      ventas++;
      if (v % 150 === 7) {
        await llamar('devoluciones:registrar', {
          tipo: 'CANCELACION',
          claveIdempotencia: `medicion-dev-${dia}-${v}`,
          ventaId: venta.id,
          motivo: 'Medición',
          reintegroEntregado: true,
        });
      }
    }
    const estado = (await llamar('caja:estado')) as { sesion: { esperadoCentavos?: number } };
    void estado;
    await llamar('caja:cerrar', { contadoCentavos: 0, nota: '' });
    if (dia % 90 === 0) console.log(`  día ${dia}/${dias} · ${ventas} ventas`);
  }
  await llamar('respaldos:configurar', { contrasena: 'copias-medicion-1' });
  await llamar('respaldos:elegirCarpeta');
  db.pragma('synchronous = FULL');
  db.pragma('wal_checkpoint(TRUNCATE)');
  db.close();
  const tamano = fs.statSync(ruta).size;
  console.log(`Base generada: ${anios} años, ${ventas} ventas en ${Math.round((Date.now() - inicio) / 1000)} s · ${(tamano / MB).toFixed(1)} MB`);
}

async function medirCopia(
  db: ReturnType<typeof abrirBase>,
  ruta: string,
  carpeta: string,
  pendrive: string,
  llamar: (canal: string, entrada?: unknown) => Promise<never>,
): Promise<void> {
  await llamar('acceso:iniciarSesion', { rol: 'OWNER', contrasena: 'propietario-123' });
  console.log(`Base: ${(fs.statSync(ruta).size / MB).toFixed(1)} MB · memoria del proceso al empezar ${(process.memoryUsage().rss / MB).toFixed(0)} MB`);

  // Memoria: se muestrea el RSS cada 20 ms mientras corre cada operación.
  const medir = async <T>(nombre: string, operacion: () => Promise<T>): Promise<T> => {
    if (global.gc) global.gc();
    const antes = process.memoryUsage().rss;
    let pico = antes;
    let bloqueoMax = 0;
    let ultimo = Date.now();
    const muestreo = setInterval(() => {
      pico = Math.max(pico, process.memoryUsage().rss);
      const ahora = Date.now();
      bloqueoMax = Math.max(bloqueoMax, ahora - ultimo - 20);
      ultimo = ahora;
    }, 20);
    const t = Date.now();
    const resultado = await operacion();
    clearInterval(muestreo);
    console.log(
      `${nombre}: ${Date.now() - t} ms · memoria +${((pico - antes) / MB).toFixed(0)} MB (pico ${(pico / MB).toFixed(0)} MB) · bloqueo máximo del hilo ~${bloqueoMax} ms`,
    );
    return resultado;
  };

  const copia = (await medir('Copia cifrada completa (instantánea + cifrado + verificación)', () => llamar('respaldos:crear'))) as {
    archivo: string;
    tamanoBytes: number;
  };
  console.log(`Archivo: ${(copia.tamanoBytes / MB).toFixed(1)} MB`);

  const archivo = path.join(pendrive, copia.archivo);
  await medir('Descifrado completo a disco (restaurar)', async () => {
    const { cabecera } = await leerCabecera(archivo);
    const privada = await abrirLlavero(cabecera.llavero, 'copias-medicion-1');
    const destino = await fs.promises.open(path.join(carpeta, 'restaurada.db'), 'w');
    await recorrerBloques(archivo, claveConPrivada(cabecera, privada!), async (parte) => {
      await destino.write(parte);
    });
    await destino.close();
  });
  const t0 = Date.now();
  db.serialize();
  console.log(`Instantánea sola (serialize, con la base ya en caché): ${Date.now() - t0} ms`);
  db.close();
  fs.rmSync(pendrive, { recursive: true, force: true });
  fs.rmSync(path.join(carpeta, 'restaurada.db'), { force: true });
}

principal().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
