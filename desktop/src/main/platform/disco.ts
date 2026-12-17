/**
 * Espacio libre en disco.
 *
 * El instalador moderno (Node 18.15 o más nuevo) usa fs.statfs. El clásico (Node 16, Electron 22)
 * no lo tiene: en Windows se consulta a wmic (liviano, presente en Windows 7 a 10) y, si no está,
 * a .NET con PowerShell; en otros sistemas, a `df`. Si no se puede saber, devuelve null y quien
 * llama decide. Se consulta cada 30 s como mucho, por eso importa que sea liviano.
 */
import fs from 'fs';
import path from 'path';

import { argumentosPowershell, ejecutarConsola, leerValores } from './consola';

type Statfs = (ruta: string) => Promise<{ bavail: number | bigint; bsize: number | bigint }>;

const LIMITE_MS = 15_000;

function bytesValidos(texto: string | undefined): number | null {
  if (!texto || !/^\d+$/.test(texto.trim())) return null;
  const bytes = Number(texto.trim());
  return Number.isSafeInteger(bytes) ? bytes : null;
}

/** Espacio libre de una unidad de Windows ("C:") sin fs.statfs: wmic y, si falla, PowerShell. */
export async function espacioLibreDeConsola(unidad: string): Promise<number | null> {
  const wmic = await ejecutarConsola(
    'wmic',
    ['logicaldisk', 'where', `DeviceID='${unidad}'`, 'get', 'FreeSpace', '/value'],
    LIMITE_MS,
  );
  const porWmic = bytesValidos(leerValores(wmic).FreeSpace);
  if (porWmic !== null) return porWmic;
  const salida = await ejecutarConsola(
    'powershell.exe',
    argumentosPowershell(`(New-Object System.IO.DriveInfo('${unidad}')).AvailableFreeSpace`),
    LIMITE_MS,
  );
  return bytesValidos(salida ?? undefined);
}

/** La carpeta existente más cercana (el destino puede no haberse creado todavía). */
function carpetaExistente(ruta: string): string | null {
  let actual = path.resolve(ruta);
  for (;;) {
    if (fs.existsSync(actual)) return actual;
    const padre = path.dirname(actual);
    if (padre === actual) return null;
    actual = padre;
  }
}

export async function espacioLibre(ruta: string): Promise<number | null> {
  const carpeta = carpetaExistente(ruta);
  if (carpeta === null) return null;

  // Se comprueba en tiempo de ejecución: existe en el moderno y falta en el clásico.
  // eslint-disable-next-line n/no-unsupported-features/node-builtins
  const statfs = (fs.promises as unknown as { statfs?: Statfs }).statfs;
  if (statfs) {
    try {
      const datos = await statfs(carpeta);
      return Number(datos.bavail) * Number(datos.bsize);
    } catch {
      return null;
    }
  }

  if (process.platform === 'win32') {
    const raiz = path.parse(carpeta).root;
    // Las rutas de red (\\servidor\carpeta) no tienen letra de unidad: no se puede saber.
    if (!/^[A-Za-z]:\\?$/.test(raiz)) return null;
    return espacioLibreDeConsola(raiz.slice(0, 2).toUpperCase());
  }

  const salida = await ejecutarConsola('df', ['-Pk', carpeta], LIMITE_MS);
  const columnas = salida?.trim().split('\n').pop()?.split(/\s+/);
  const kb = Number(columnas?.[3]);
  return Number.isFinite(kb) ? kb * 1024 : null;
}
