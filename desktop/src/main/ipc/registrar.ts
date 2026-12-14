import { ipcMain } from 'electron';

import { CANALES } from '../../shared/canales';
import type { crearProcesador } from './procesador';

type Procesar = ReturnType<typeof crearProcesador>;

/** Conecta cada canal de CANALES con el procesador común. Un único argumento por mensaje. */
export function registrarCanales(procesar: Procesar): void {
  for (const canal of CANALES) {
    ipcMain.handle(canal, (evento, entrada: unknown) =>
      procesar(canal, { id: evento.sender.id, url: evento.senderFrame?.url }, entrada),
    );
  }
}
