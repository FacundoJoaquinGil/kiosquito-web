/**
 * Preload: única puerta entre la interfaz (sandbox, sin Node) y el proceso principal.
 *
 * Expone `window.kiosquito.<modulo>.<accion>(entrada)` para cada canal de CANALES.
 * Nunca expone `ipcRenderer` ni ninguna otra API de Electron o de Node.
 * La validación real de cada mensaje ocurre en el proceso principal.
 */
import { contextBridge, ipcRenderer } from 'electron';

import { CANALES } from '../shared/canales';

const api: Record<string, Record<string, (entrada?: unknown) => Promise<unknown>>> = {};

for (const canal of CANALES) {
  const [modulo, accion] = canal.split(':') as [string, string];
  const funciones = (api[modulo] ??= {});
  // Se envía un único argumento; cualquier argumento extra se descarta.
  funciones[accion] = (entrada?: unknown) => ipcRenderer.invoke(canal, entrada);
}

contextBridge.exposeInMainWorld('kiosquito', Object.freeze(api));
