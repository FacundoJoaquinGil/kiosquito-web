/**
 * Archivos de texto que solo crecen (registros y mediciones).
 *
 * Si se corta la luz mientras Windows agranda uno de estos archivos, NTFS puede dejar el tamaño
 * nuevo con el final relleno de bytes nulos, y lo que se escriba después queda pegado detrás de
 * esa basura (pasó en la máquina virtual de referencia, etapa 11: 54 bytes nulos en medio de un
 * CSV). Antes de la primera escritura de cada sesión se recortan los nulos del final y, si la
 * última línea quedó a medias, se cierra, así lo nuevo empieza en una línea limpia.
 */
import fs from 'fs';

/** Cuánto del final se revisa: un corte deja como mucho unos pocos bloques de ceros. */
const COLA_BYTES = 64 * 1024;

export function repararCola(ruta: string): void {
  let descriptor: number | undefined;
  try {
    descriptor = fs.openSync(ruta, 'r+');
    const tamano = fs.fstatSync(descriptor).size;
    if (tamano === 0) return;
    const leer = Math.min(tamano, COLA_BYTES);
    const cola = Buffer.alloc(leer);
    fs.readSync(descriptor, cola, 0, leer, tamano - leer);
    let fin = leer;
    while (fin > 0 && cola[fin - 1] === 0) fin -= 1;
    const nuevoTamano = tamano - (leer - fin);
    if (nuevoTamano !== tamano) fs.ftruncateSync(descriptor, nuevoTamano);
    if (nuevoTamano > 0 && cola[fin - 1] !== 0x0a) fs.writeSync(descriptor, '\n', nuevoTamano);
  } catch {
    // El archivo no existe o no se puede tocar: se escribe igual, como antes.
  } finally {
    if (descriptor !== undefined) fs.closeSync(descriptor);
  }
}

