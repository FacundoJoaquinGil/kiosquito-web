/**
 * Prueba de humo para el runtime del instalador clásico (Electron 22: Node 16.17,
 * better-sqlite3 9.6, SQLite 3.45). Se ejecuta con `npm run test:clasico`.
 * Verifica que el código del proceso principal, compilado con el piso de
 * compatibilidad, funciona de verdad en ese runtime.
 */
import assert from 'assert';
import fs from 'fs';
import os from 'os';
import path from 'path';

import { abrirBase, comprobarIntegridad } from '../../src/main/db/conexion';
import { MIGRACIONES } from '../../src/main/db/migraciones';
import { migrar, versionEsquema } from '../../src/main/db/migrador';
import { respaldarAntesDeMigrar } from '../../src/main/db/respaldo-previo';
import { crearProcesador } from '../../src/main/ipc/procesador';
import { crearManejadores, crearModulos } from '../../src/main/modules';
import { aplicarRestauracionPendiente } from '../../src/main/db/restauracion';
import { espacioLibre } from '../../src/main/platform/disco';
import { ServicioSistema } from '../../src/main/modules/sistema/servicio';
import { Sesion } from '../../src/main/sesion';

async function principal(): Promise<void> {
  const carpeta = fs.mkdtempSync(path.join(os.tmpdir(), 'kiosquito-clasico-'));
  const ruta = path.join(carpeta, 'kiosquito.db');
  const entorno = {
    version: 'humo',
    variante: 'clasico' as const,
    rutaBase: ruta,
    inicioProceso: Date.now(),
    plataforma: { sistema: os.type(), release: os.release(), arquitectura: process.arch, memoriaTotalMb: 0 },
    versiones: { electron: process.versions.electron ?? '', chrome: '', node: process.versions.node },
  };

  try {
    // 1. Base nueva: pragmas y migraciones.
    let db = abrirBase(ruta);
    assert.strictEqual(db.pragma('journal_mode', { simple: true }), 'wal');
    await migrar(db, MIGRACIONES);
    assert.strictEqual(versionEsquema(db), MIGRACIONES.length);

    // 2. Arranque, cierre inesperado y detección.
    let servicio = new ServicioSistema(db, entorno);
    assert.deepStrictEqual(servicio.registrarArranque(), { cierreAnteriorLimpio: true });
    db.close();
    db = abrirBase(ruta);
    servicio = new ServicioSistema(db, entorno);
    assert.deepStrictEqual(servicio.registrarArranque(), { cierreAnteriorLimpio: false });
    assert.strictEqual(comprobarIntegridad(db, true), 'ok');

    // 3. IPC con validación Zod en Node 16.
    const sesion = new Sesion();
    const procesar = crearProcesador({
      manejadores: crearManejadores(db, servicio, sesion),
      rolActual: () => sesion.rol(),
      remitenteValido: (r) => r.id === 1,
      registrarError: () => undefined,
    });
    const respuesta = await procesar('sistema:info', { id: 1, url: 'app://kiosquito/' }, undefined);
    assert.ok(respuesta.ok, 'sistema:info debería responder');
    const invalida = await procesar('sistema:info', { id: 1, url: 'app://kiosquito/' }, { x: 1 });
    assert.ok(!invalida.ok && invalida.error.codigo === 'ENTRADA_INVALIDA');

    // 4. Copia previa con la API de backup y serialización en memoria (respaldos cifrados, etapa 8).
    const copia = await respaldarAntesDeMigrar(db, path.join(carpeta, 'respaldos'), 1);
    assert.ok(fs.existsSync(copia));
    assert.ok(db.serialize().length > 0);

    // 5. Configuración, ingreso por rol y permisos (etapa 2): scrypt con los parámetros reales en Node 16.
    const origen = { id: 1, url: 'app://kiosquito/' };
    const configuracion = await procesar('comercio:configurar', origen, {
      comercio: { nombre: 'Kiosco Humo', propietario: 'Ana', cuit: '', direccion: '', telefono: '' },
      contrasenaPropietario: 'propietario-123',
      contrasenaEmpleado: '4321',
    });
    assert.ok(configuracion.ok, 'la configuración inicial debería funcionar');

    // 6. Stock (etapa 3): triggers de la migración 0003 en SQLite 3.45.
    const alta = await procesar('productos:crear', origen, {
      nombre: 'Queso cremoso',
      codigo: '',
      descripcion: '',
      categoriaId: null,
      unidadVenta: 'KG',
      precioCentavos: 1250000,
      stockMinimoMilesimas: null,
      stockInicialMilesimas: 2500,
    });
    assert.ok(alta.ok, 'el alta de producto debería funcionar');
    const productoId = (alta.datos as { id: number }).id;
    const ajuste = await procesar('stock:ajustar', origen, { modo: 'CONTEO', productoId, stockRealMilesimas: 1750, nota: '' });
    assert.ok(ajuste.ok && (ajuste.datos as { stockMilesimas: number }).stockMilesimas === 1750);
    assert.throws(() => db.prepare('UPDATE productos SET stock = 1 WHERE id = ?').run(productoId), /STOCK_SOLO_POR_MOVIMIENTOS/);
    assert.throws(() => db.prepare('DELETE FROM movimientos_stock').run(), /MOVIMIENTOS_INMUTABLES/);

    // 7. Caja (etapa 4): triggers de la migración 0004 en SQLite 3.45.
    assert.ok((await procesar('caja:abrir', origen, { montoInicialCentavos: 100000, nota: '' })).ok);
    assert.ok((await procesar('caja:registrar', origen, { tipo: 'EGRESO', importeCentavos: 25000, descripcion: 'Bolsas' })).ok);
    const cierre = await procesar('caja:cerrar', origen, { contadoCentavos: 70000, nota: '' });
    assert.ok(cierre.ok && (cierre.datos as { diferenciaCentavos: number }).diferenciaCentavos === -5000);
    assert.throws(() => db.prepare('DELETE FROM movimientos_caja').run(), /CAJA_INMUTABLE/);

    // 8. Venta (etapa 5): transacción completa e idempotencia en SQLite 3.45.
    assert.ok((await procesar('caja:abrir', origen, { montoInicialCentavos: 0, nota: '' })).ok);
    const pedido = {
      claveIdempotencia: 'humo-clasico-1',
      items: [{ productoId, cantidadMilesimas: 250 }],
      metodoPago: 'EFECTIVO',
      pagaConCentavos: 500000,
      totalEsperadoCentavos: 312500,
    };
    const [primeraVenta, repetida] = await Promise.all([procesar('ventas:registrar', origen, pedido), procesar('ventas:registrar', origen, pedido)]);
    assert.ok(primeraVenta.ok && repetida.ok);
    assert.strictEqual((primeraVenta.datos as { id: number }).id, (repetida.datos as { id: number }).id);
    assert.strictEqual((primeraVenta.datos as { vueltoCentavos: number }).vueltoCentavos, 187500);

    // 9. Devolución (etapa 6): triggers de la migración 0006 en SQLite 3.45.
    const ventaId = (primeraVenta.datos as { id: number; items: { id: number }[] }).id;
    const itemId = (primeraVenta.datos as { items: { id: number }[] }).items[0]!.id;
    const devolucion = await procesar('devoluciones:registrar', origen, {
      tipo: 'DEVOLUCION',
      claveIdempotencia: 'humo-devolucion-1',
      ventaId,
      items: [{ itemVentaId: itemId, cantidadMilesimas: 100, reponerStock: true }],
      motivo: 'Prueba',
      reintegroEntregado: true,
    });
    assert.ok(devolucion.ok && (devolucion.datos as { venta: { estado: string } }).venta.estado === 'DEVOLUCION_PARCIAL');
    assert.throws(() => db.prepare('DELETE FROM devoluciones').run(), /DEVOLUCION_INMUTABLE/);
    await procesar('acceso:cerrarSesion', origen, undefined);
    const ingreso = await procesar('acceso:iniciarSesion', origen, { rol: 'EMPLOYEE', contrasena: '4321' });
    assert.ok(ingreso.ok && sesion.rol() === 'EMPLOYEE');
    const denegado = await procesar('comercio:obtener', origen, undefined);
    assert.ok(!denegado.ok && denegado.error.codigo === 'NO_AUTORIZADO');

    // 10. Copias cifradas (etapa 8): X25519, scrypt, HKDF y AES-GCM de BoringSSL en Electron 22,
    //     espacio libre sin fs.statfs, y restauración completa.
    const libre = await espacioLibre(carpeta);
    assert.ok(libre !== null && libre > 0, 'el espacio libre se obtiene sin fs.statfs');
    const pendrive = path.join(carpeta, 'pendrive');
    fs.mkdirSync(pendrive);
    let reinicios = 0;
    let elegido: string | null = null;
    const modulos = crearModulos(db, servicio, sesion, {
      respaldos: {
        elegirCarpeta: async () => pendrive,
        elegirArchivo: async () => elegido,
        reiniciar: () => {
          reinicios++;
        },
      },
    });
    const copias = crearProcesador({
      manejadores: modulos.manejadores,
      bloqueo: (canal) => modulos.respaldos.bloqueo(canal),
      rolActual: () => sesion.rol(),
      remitenteValido: () => true,
      registrarError: () => undefined,
    });
    await copias('acceso:cerrarSesion', origen, undefined);
    assert.ok((await copias('acceso:iniciarSesion', origen, { rol: 'OWNER', contrasena: 'propietario-123' })).ok);
    const configuradas = await copias('respaldos:configurar', origen, { contrasena: 'copias-humo-2026' });
    assert.ok(configuradas.ok, 'configurar copias');
    assert.ok((await copias('respaldos:elegirCarpeta', origen, undefined)).ok);
    const hecha = await copias('respaldos:crear', origen, undefined);
    assert.ok(hecha.ok && (hecha.datos as { estado: string }).estado === 'OK', 'copia en el pendrive');
    elegido = path.join(pendrive, (hecha.datos as { archivo: string }).archivo);
    assert.ok(!fs.readFileSync(elegido).includes(Buffer.from('Queso cremoso')), 'la copia está cifrada');
    assert.ok((await copias('categorias:crear', origen, { nombre: 'Después de la copia' })).ok);
    assert.ok((await copias('respaldos:elegirArchivo', origen, undefined)).ok);
    const clave = (configuradas.datos as { claveRecuperacion: string }).claveRecuperacion;
    const restaurada = await copias('respaldos:restaurar', origen, { credencial: clave });
    assert.ok(restaurada.ok && reinicios === 1, 'restauración lista con la clave de recuperación');
    db.close();
    assert.ok(aplicarRestauracionPendiente(ruta, path.join(carpeta, 'respaldos')) !== null);
    db = abrirBase(ruta);
    await migrar(db, MIGRACIONES);
    assert.strictEqual(comprobarIntegridad(db, true), 'ok');
    assert.strictEqual(db.prepare<[], { n: number }>('SELECT count(*) AS n FROM categorias').get()?.n, 0);
    assert.strictEqual(db.prepare<[], { nombre: string }>('SELECT nombre FROM productos').get()?.nombre, 'Queso cremoso');
    servicio = new ServicioSistema(db, entorno);
    servicio.registrarArranque();

    const sqlite = servicio.info().versiones.sqlite;
    servicio.marcarCierreLimpio();
    db.close();
    console.log(
      `Prueba de humo del instalador clásico: OK · Electron ${process.versions.electron} · Node ${process.versions.node} · SQLite ${sqlite}`,
    );
  } finally {
    fs.rmSync(carpeta, { recursive: true, force: true });
  }
}

principal().catch((error: unknown) => {
  console.error('Prueba de humo del instalador clásico: FALLÓ');
  console.error(error);
  process.exit(1);
});
