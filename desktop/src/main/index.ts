/**
 * Punto de entrada del proceso principal.
 *
 * Orden de arranque:
 *   1. Instancia única (dos instancias escribiendo la misma base es inaceptable).
 *   2. Base de datos: aplicar una restauración pendiente, abrir, migrar (con copia previa) y
 *      detectar cierres inesperados. Si la copia restaurada no abre, vuelve la base anterior.
 *   3. Protocolo app://, canales IPC y ventana.
 * Si la base no se puede abrir de forma segura, se avisa y se cierra sin tocar nada.
 */
import os from 'os';
import path from 'path';
import fs from 'fs';
import { app, dialog, type BrowserWindow } from 'electron';

import { ErrorDominio } from '../shared/errores';
import { abrirBase, type Base } from './db/conexion';
import { MIGRACIONES } from './db/migraciones';
import { migrar } from './db/migrador';
import { respaldarAntesDeMigrar } from './db/respaldo-previo';
import { aplicarRestauracionPendiente, revertirRestauracion, type DatosRestauracion } from './db/restauracion';
import { crearProcesador } from './ipc/procesador';
import { registrarCanales } from './ipc/registrar';
import { crearModulos } from './modules';
import { CLAVE_DESARROLLO, Verificador, clavesDesdeTexto } from './modules/licencia/documento';
import { registrarRestauracion } from './modules/respaldos/servicio';
import { ServicioSistema } from './modules/sistema/servicio';
import { registrarEsquemaPrivilegiado, registrarProtocolo } from './platform/protocolo';
import { Registro } from './platform/registro';
import { espacioLibre } from './platform/disco';
import { huellaSimulada, obtenerHuella } from './platform/huella';
import { transporteElectron } from './platform/http';
import { crearCarpetas, resolverRutas, type Rutas } from './platform/rutas';
import { varianteActual } from './platform/runtime';
import { URL_INICIO, esOrigenPropio } from './platform/seguridad';
import { Sesion } from './sesion';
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

  let db: Base;
  let sistema: ServicioSistema;
  let avisoRestauracion: string | null = null;
  try {
    // Una copia restaurada desde la app queda lista y se aplica acá, antes de abrir la base.
    const restauracion = aplicarRestauracionPendiente(rutas.base, rutas.respaldosInternos);
    if (restauracion) registro.info('Restauración aplicada', restauracion);
    try {
      ({ db, sistema } = await abrirDatos(rutas, registro, restauracion));
    } catch (error) {
      if (!restauracion) throw error;
      registro.error('La copia restaurada no se pudo abrir; vuelven los datos anteriores', error);
      revertirRestauracion(rutas.base, rutas.respaldosInternos);
      ({ db, sistema } = await abrirDatos(rutas, registro, null));
      avisoRestauracion =
        'No se pudo abrir la copia restaurada. Kiosquito siguió con los datos que tenía antes, sin cambios. Probá con otra copia o avisá al soporte.';
    }
  } catch (error) {
    registro.error('No se pudo abrir la base de datos', error);
    registro.cerrar();
    dialog.showErrorBox('Kiosquito no pudo abrir los datos', mensajeDeArranque(error));
    app.exit(1);
    return;
  }

  aplicarPoliticasDeContenido(urlDesarrollo);
  registrarProtocolo(rutas.renderer);

  const sesion = new Sesion();
  // Los instaladores confían solo en las claves inyectadas al compilar; sin empaquetar (desarrollo y
  // pruebas de punta a punta) se agrega la clave de desarrollo y se puede cambiar el servidor.
  const urlLicencias = (enDesarrollo && process.env.KIOSQUITO_URL_LICENCIAS) || __URL_LICENCIAS__;
  const clavesLicencias = [...clavesDesdeTexto(__CLAVES_LICENCIAS__), ...(enDesarrollo ? [CLAVE_DESARROLLO] : [])];
  const huellaPrueba = enDesarrollo ? process.env.KIOSQUITO_HUELLA : undefined;
  const { manejadores, respaldos, licencia } = crearModulos(db, sistema, sesion, {
    licencia: {
      archivo: rutas.licencia,
      verificador: new Verificador(clavesLicencias),
      huella: () => (huellaPrueba ? Promise.resolve(huellaSimulada(huellaPrueba)) : obtenerHuella()),
      transporte: urlLicencias ? transporteElectron(urlLicencias) : null,
      app: { version: __VERSION_APP__, variante: varianteActual() },
      registrar: (mensaje, datos) => registro.info(mensaje, datos),
    },
    respaldos: {
      rutas: { base: rutas.base, internas: rutas.respaldosInternos, copias: rutas.copias },
      versionApp: __VERSION_APP__,
      espacioLibre,
      elegirCarpeta: () => elegirCarpeta(),
      elegirArchivo: () => elegirArchivo(),
      reiniciar: () => {
        // Se deja un momento para que la interfaz muestre que va a reiniciarse.
        setTimeout(() => {
          if (!(enDesarrollo && process.env.KIOSQUITO_SIN_REINICIO)) app.relaunch();
          app.quit();
        }, 1500);
      },
      registrar: (mensaje, datos) => registro.info(mensaje, datos),
    },
  });
  // Licencia: la huella se lee en segundo plano; hasta tenerla, las operaciones nuevas esperan.
  void licencia.estado().then((estado) => registro.info('Licencia', { modo: estado.modo }));
  const revisarLicencia = () => void licencia.revisar(true).then((estado) => registro.info('Licencia revisada', { modo: estado.modo }));
  setTimeout(revisarLicencia, 2 * 60_000).unref();
  setInterval(revisarLicencia, 6 * 60 * 60_000).unref();

  respaldos.alIniciar();
  void respaldos.disco(true);
  // Copia diaria, copias pendientes y espacio en disco: un minuto después de abrir y cada 5 minutos.
  const tarea = () => void respaldos.tarea().catch((error) => registro.error('Tarea de copias', error));
  setTimeout(tarea, 60_000).unref();
  setInterval(tarea, 5 * 60_000).unref();

  registrarCanales(
    crearProcesador({
      manejadores,
      bloqueo: (canal) => respaldos.bloqueo(canal) ?? licencia.bloqueo(canal),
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
  if (avisoRestauracion) {
    const aviso = avisoRestauracion;
    ventana.once('ready-to-show', () => {
      if (ventana) void dialog.showMessageBox(ventana, { type: 'warning', title: 'Restauración', message: aviso });
    });
  }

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

async function abrirDatos(
  rutas: Rutas,
  registro: Registro,
  restauracion: DatosRestauracion | null,
): Promise<{ db: Base; sistema: ServicioSistema }> {
  let db: Base | undefined;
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
    if (restauracion) registrarRestauracion(base, restauracion);

    const sistema = new ServicioSistema(base, {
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
    return { db: base, sistema };
  } catch (error) {
    db?.close();
    throw error;
  }
}

/**
 * Carpeta para las copias (pendrive, disco externo). En desarrollo, las pruebas de punta a
 * punta la fijan con KIOSQUITO_E2E_CARPETA porque no pueden manejar el diálogo de Windows.
 */
async function elegirCarpeta(): Promise<string | null> {
  if (enDesarrollo && process.env.KIOSQUITO_E2E_CARPETA) return process.env.KIOSQUITO_E2E_CARPETA;
  if (!ventana) return null;
  const respuesta = await dialog.showOpenDialog(ventana, {
    title: 'Elegí dónde guardar las copias de seguridad',
    buttonLabel: 'Guardar las copias acá',
    properties: ['openDirectory', 'createDirectory'],
  });
  return respuesta.canceled ? null : (respuesta.filePaths[0] ?? null);
}

/** Archivo de copia a restaurar. En desarrollo, KIOSQUITO_E2E_ARCHIVO es una carpeta: se usa su copia más reciente. */
async function elegirArchivo(): Promise<string | null> {
  const prueba = enDesarrollo ? process.env.KIOSQUITO_E2E_ARCHIVO : undefined;
  if (prueba) {
    const copias = fs
      .readdirSync(prueba)
      .filter((nombre) => nombre.endsWith('.kqb'))
      .map((nombre) => path.join(prueba, nombre))
      .sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs);
    return copias[0] ?? null;
  }
  if (!ventana) return null;
  const respuesta = await dialog.showOpenDialog(ventana, {
    title: 'Elegí la copia de seguridad a restaurar',
    buttonLabel: 'Usar esta copia',
    properties: ['openFile'],
    filters: [{ name: 'Copias de Kiosquito', extensions: ['kqb'] }],
  });
  return respuesta.canceled ? null : (respuesta.filePaths[0] ?? null);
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
