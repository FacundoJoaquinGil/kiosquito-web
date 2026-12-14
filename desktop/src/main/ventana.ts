/**
 * Ventana principal y políticas de seguridad del contenido web.
 * Recomendaciones oficiales de Electron: aislamiento de contexto, sandbox, sin Node
 * en la interfaz, sin navegación ni ventanas nuevas, permisos denegados.
 */
import { BrowserWindow, Menu, app, session, type WebContents } from 'electron';

import { esOrigenPropio } from './platform/seguridad';

export interface OpcionesVentana {
  urlInicio: string;
  preload: string;
  urlDesarrollo: string | undefined;
  alMostrarse: () => void;
}

export function crearVentanaPrincipal(opciones: OpcionesVentana): BrowserWindow {
  const ventana = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 1024,
    minHeight: 600,
    show: false,
    backgroundColor: '#f8fafc',
    title: 'Kiosquito',
    autoHideMenuBar: true,
    webPreferences: {
      preload: opciones.preload,
      contextIsolation: true,
      nodeIntegration: false,
      nodeIntegrationInWorker: false,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
      webviewTag: false,
      spellcheck: false,
      devTools: !app.isPackaged,
    },
  });

  ventana.once('ready-to-show', () => {
    ventana.maximize();
    ventana.show();
    opciones.alMostrarse();
  });

  void ventana.loadURL(opciones.urlInicio);
  return ventana;
}

/** Políticas que se aplican a todo contenido web de la aplicación. */
export function aplicarPoliticasDeContenido(urlDesarrollo: string | undefined): void {
  if (app.isPackaged) Menu.setApplicationMenu(null);

  session.defaultSession.setPermissionRequestHandler((_contenido, _permiso, responder) => responder(false));
  session.defaultSession.setPermissionCheckHandler(() => false);

  // Sin corrector ortográfico: evita que Chromium descargue diccionarios de Internet.
  session.defaultSession.setSpellCheckerEnabled(false);
  session.defaultSession.setSpellCheckerLanguages([]);

  app.on('web-contents-created', (_evento, contenido: WebContents) => {
    contenido.on('will-navigate', (evento, url) => {
      if (!esOrigenPropio(url, urlDesarrollo)) evento.preventDefault();
    });
    contenido.on('will-redirect', (evento, url) => {
      if (!esOrigenPropio(url, urlDesarrollo)) evento.preventDefault();
    });
    contenido.on('will-attach-webview', (evento) => evento.preventDefault());
    contenido.setWindowOpenHandler(() => ({ action: 'deny' }));
  });
}
