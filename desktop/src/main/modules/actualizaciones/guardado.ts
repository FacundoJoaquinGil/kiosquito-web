/**
 * Estado de las actualizaciones guardado fuera de la base (actualizaciones/estado.json), porque
 * se necesita antes de abrirla: para saber si la última instalación terminó bien y, si las
 * migraciones de la versión nueva fallan, para volver a la versión anterior sin Internet.
 */
import { createHash } from 'crypto';
import fs from 'fs';
import path from 'path';

export interface InstaladorGuardado {
  version: string;
  archivo: string;
  sha512: string;
}

export interface ResultadoActualizacion {
  tipo: 'ACTUALIZADA' | 'FALLIDA';
  desde: string;
  hacia: string;
  en: string;
}

export interface GuardadoActualizaciones {
  /** Instalación lanzada: se confirma en el inicio siguiente. */
  instalando: (InstaladorGuardado & { desde: string; en: string }) | null;
  /** Instalador de la versión que está corriendo (si llegó por actualización). */
  instaladorActual: InstaladorGuardado | null;
  /** Instalador de la versión anterior: permite volver sin Internet. */
  instaladorAnterior: InstaladorGuardado | null;
  /** Actualización descargada y comprobada, lista para instalar. */
  descargada: (InstaladorGuardado & { tamano: number; notas: string; publicada: string }) | null;
  ultimoResultado: ResultadoActualizacion | null;
}

const VACIO: GuardadoActualizaciones = {
  instalando: null,
  instaladorActual: null,
  instaladorAnterior: null,
  descargada: null,
  ultimoResultado: null,
};

export function leerGuardado(carpeta: string): GuardadoActualizaciones {
  try {
    return { ...VACIO, ...(JSON.parse(fs.readFileSync(path.join(carpeta, 'estado.json'), 'utf8')) as Partial<GuardadoActualizaciones>) };
  } catch {
    return { ...VACIO };
  }
}

export function escribirGuardado(carpeta: string, guardado: GuardadoActualizaciones): void {
  fs.mkdirSync(carpeta, { recursive: true });
  const destino = path.join(carpeta, 'estado.json');
  const descriptor = fs.openSync(`${destino}.part`, 'w');
  try {
    fs.writeSync(descriptor, JSON.stringify(guardado));
    fs.fsyncSync(descriptor);
  } finally {
    fs.closeSync(descriptor);
  }
  fs.renameSync(`${destino}.part`, destino);
}

/** SHA-512 en base64 de un archivo, leyéndolo de a 1 MiB. */
export async function sha512DeArchivo(ruta: string): Promise<string> {
  const hash = createHash('sha512');
  const archivo = await fs.promises.open(ruta, 'r');
  try {
    const buffer = Buffer.alloc(1024 * 1024);
    let posicion = 0;
    for (;;) {
      const { bytesRead } = await archivo.read(buffer, 0, buffer.length, posicion);
      if (bytesRead === 0) break;
      hash.update(buffer.subarray(0, bytesRead));
      posicion += bytesRead;
    }
  } finally {
    await archivo.close();
  }
  return hash.digest('base64');
}

/**
 * Al iniciar, antes de abrir la base: si había una instalación lanzada, anota cómo terminó y
 * ordena los instaladores guardados (quedan el de esta versión, el de la anterior y el descargado).
 */
export function registrarInicio(carpeta: string, versionActual: string, ahora = new Date()): GuardadoActualizaciones {
  const guardado = leerGuardado(carpeta);
  if (guardado.instalando) {
    const { desde, version: hacia, archivo, sha512 } = guardado.instalando;
    if (versionActual === hacia) {
      guardado.ultimoResultado = { tipo: 'ACTUALIZADA', desde, hacia, en: ahora.toISOString() };
      guardado.instaladorAnterior = guardado.instaladorActual;
      guardado.instaladorActual = { version: hacia, archivo, sha512 };
      guardado.descargada = null;
    } else {
      guardado.ultimoResultado = { tipo: 'FALLIDA', desde, hacia, en: ahora.toISOString() };
    }
    guardado.instalando = null;
    escribirGuardado(carpeta, guardado);
  }
  const conservar = new Set(
    [guardado.instaladorActual, guardado.instaladorAnterior, guardado.descargada].filter((i) => i !== null).map((i) => i.archivo),
  );
  try {
    for (const nombre of fs.readdirSync(carpeta)) {
      // Solo instaladores que bajó Kiosquito; nunca otra cosa.
      if ((nombre.endsWith('.exe') && !conservar.has(nombre)) || nombre.endsWith('.exe.part')) {
        if (nombre.startsWith('Kiosquito-')) fs.rmSync(path.join(carpeta, nombre), { force: true });
      }
    }
  } catch {
    // Todavía no hay carpeta de actualizaciones.
  }
  return guardado;
}

/** Instalador comprobado para volver a la versión anterior, si se conserva. */
export async function instaladorParaVolver(carpeta: string, versionActual: string): Promise<{ version: string; ruta: string } | null> {
  const anterior = leerGuardado(carpeta).instaladorAnterior;
  if (!anterior || anterior.version === versionActual) return null;
  const ruta = path.join(carpeta, anterior.archivo);
  try {
    return (await sha512DeArchivo(ruta)) === anterior.sha512 ? { version: anterior.version, ruta } : null;
  } catch {
    return null;
  }
}
