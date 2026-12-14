/**
 * Punto de entrada del proceso principal.
 *
 * Orden de arranque:
 *   1. Instancia única (dos instancias escribiendo la misma base es inaceptable).
 *   2. Base de datos: abrir, migrar (con copia previa) y detectar cierres inesperados.
 *   3. Protocolo app://, canales IPC y ventana.
 * Si la base no se puede abrir de forma segura, se avisa y se cierra sin tocar nada.
 */
import os from 'os';
import path from 'path';
import { app, dialog, type BrowserWindow } from 'electron';

import { ErrorDominio } from '../shared/errores';
import { abrirBase, type Base } from './db/conexion';
import { MIGRACIONES } from './db/migraciones';
import { migrar } from './db/migrador';
import { respaldarAntesDeMigrar } from './db/respaldo-previo';
import { crearProcesador, type Manejadores } from './ipc/procesador';
import { registrarCanales } from './ipc/registrar';
import { manejadoresSistema } from './modules/sistema/canales';
import { ServicioSistema } from './modules/sistema/servicio';
import { registrarEsquemaPrivilegiado, registrarProtocolo } from './platform/protocolo';
import { Registro } from './platform/registro';
import { crearCarpetas, resolverRutas } from './platform/rutas';
import { varianteActual } from './platform/runtime';
import { URL_INICIO, esOrigenPropio } from './platform/seguridad';
import { sesion } from './sesion';
import { aplicarPoliticasDeContenido, crearVentanaPrincipal } from './ventana';

const inicioProceso = Date.now();

const enDesarrollo = !app.isPackaged;
const urlDesarrollo = enDesarrollo && process.env.KIOSQUITO_URL_DEV ? process.env.KIOSQUITO_URL_DEV : undefined;

// En la app instalada no se admite depuración remota: permitiría manejar la interfaz desde afuera.
if (!enDesarrollo && ['remote-debugging-port', 'remote-debugging-pipe', 'inspect', 'inspect-brk'].some((s) => app.commandLine.hasSwitch(s))) {
  app.exit(1);
}

// En desarrollo los datos van a otra carpeta, para no mezclarlos nunca con los de un comercio.
if (enDesarrollo) app.setPath('userData', path.join(app.getPath('appData'), 'Kiosquito-dev'));

// Kiosquito opera sin Internet: se desactivan las conexiones de fondo de Chromium
// (actualización de componentes, chequeos de red), que además consumen CPU y disco.
app.commandLine.appendSwitch('disable-component-update');
app.commandLine.appendSwitch('disable-background-networking');

registrarEsquemaPrivilegiado();

let ventana: BrowserWindow | null = null;

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!ventana) return;
    if (ventana.isMinimized()) ventana.restore();
    ventana.focus();
  });
  void iniciar();
}

async function iniciar(): Promise<void> {
  await app.whenReady();

  const rutas = resolverRutas(
    app.getPath('userData'),
    __dirname,
    enDesarrollo ? process.env.KIOSQUITO_DATOS : undefined,
  );
  crearCarpetas(rutas);
  const registro = new Registro(path.join(rutas.registros, 'kiosquito.log'));
  registro.info('Inicio', { version: __VERSION_APP__, electron: process.versions.electron, variante: varianteActual() });

  let db: Base | undefined;
  let sistema: ServicioSistema;
  try {
    db = abrirBase(rutas.base);
    const base = db;
    const migracion = await migrar(base, MIGRACIONES, {
      respaldarAntes: async (version) => {
        const copia = await respaldarAntesDeMigrar(base, rutas.respaldosInternos, version);
        registro.info('Copia previa a la migración', { copia });
      },
    });
    if (migracion.aplicadas.length > 0) registro.info('Migraciones aplicadas', migracion);

    sistema = new ServicioSistema(base, {
      version: __VERSION_APP__,
      variante: varianteActual(),
      rutaBase: rutas.base,
      inicioProceso,
      versiones: {
        electron: process.versions.electron ?? '',
        chrome: process.versions.chrome ?? '',
        node: process.versions.node,
      },
      plataforma: {
        sistema: os.type(),
        release: os.release(),
        arquitectura: process.arch,
        memoriaTotalMb: Math.round(os.totalmem() / (1024 * 1024)),
      },
    });
    const arranque = sistema.registrarArranque();
    if (!arranque.cierreAnteriorLimpio) registro.aviso('La sesión anterior no se cerró normalmente; integridad verificada');
  } catch (error) {
    registro.error('No se pudo abrir la base de datos', error);
    registro.cerrar();
    db?.close();
    dialog.showErrorBox('Kiosquito no pudo abrir los datos', mensajeDeArranque(error));
    app.exit(1);
    return;
  }

  aplicarPoliticasDeContenido(urlDesarrollo);
  registrarProtocolo(rutas.renderer);

  const manejadores: Manejadores = { ...manejadoresSistema(sistema) };
  registrarCanales(
    crearProcesador({
      manejadores,
      rolActual: () => sesion.rol(),
      remitenteValido: (remitente) =>
        ventana !== null && remitente.id === ventana.webContents.id && esOrigenPropio(remitente.url, urlDesarrollo),
      registrarError: (mensaje, datos) => registro.error(mensaje, datos),
    }),
  );

  ventana = crearVentanaPrincipal({
    urlInicio: urlDesarrollo ?? URL_INICIO,
    preload: rutas.preload,
    urlDesarrollo,
    alMostrarse: () => {
      sistema.registrarVentanaLista(Date.now());
      registro.info('Ventana visible', { arranqueMs: Date.now() - inicioProceso });
    },
  });
  ventana.on('closed', () => {
    ventana = null;
  });

  app.on('window-all-closed', () => app.quit());

  const base = db;
  app.on('will-quit', () => {
    try {
      sistema.marcarCierreLimpio();
      base.close();
      registro.info('Cierre limpio');
    } catch (error) {
      registro.error('Error al cerrar', error);
    } finally {
      registro.cerrar();
    }
  });
}

function mensajeDeArranque(error: unknown): string {
  if (error instanceof ErrorDominio) return error.message;
  const codigo = (error as { code?: unknown } | null)?.code;
  if (codigo === 'SQLITE_CORRUPT' || codigo === 'SQLITE_NOTADB') {
    return 'Los datos de Kiosquito están dañados. No se modificó nada. Contactá al soporte para restaurar una copia de seguridad.';
  }
  if (codigo === 'SQLITE_FULL' || codigo === 'ENOSPC') {
    return 'No hay espacio suficiente en el disco para abrir los datos. Liberá espacio y volvé a abrir Kiosquito.';
  }
  return 'Ocurrió un error al abrir los datos. No se modificó nada. Reiniciá la computadora y, si se repite, contactá al soporte.';
}
