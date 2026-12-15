/**
 * Espacio libre en disco.
 *
 * El instalador moderno (Node 18.15 o más nuevo) usa fs.statfs. El clásico (Node 16, Electron 22)
 * no lo tiene: en Windows se consulta a .NET con PowerShell (presente desde Windows 7) y en
 * otros sistemas a `df`. Si no se puede saber, devuelve null y quien llama decide.
 */
import { execFile } from 'child_process';
import fs from 'fs';
import path from 'path';

type Statfs = (ruta: string) => Promise<{ bavail: number | bigint; bsize: number | bigint }>;

function ejecutar(comando: string, argumentos: string[]): Promise<string | null> {
  return new Promise((resolver) => {
    execFile(comando, argumentos, { timeout: 15_000, windowsHide: true }, (error, salida) =>
      resolver(error ? null : String(salida)),
    );
  });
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
    const salida = await ejecutar('powershell.exe', [
      '-NoProfile',
      '-NonInteractive',
      '-Command',
      `(New-Object System.IO.DriveInfo('${raiz.slice(0, 2)}')).AvailableFreeSpace`,
    ]);
    const bytes = Number(salida?.trim());
    return Number.isFinite(bytes) && bytes >= 0 ? bytes : null;
  }

  const salida = await ejecutar('df', ['-Pk', carpeta]);
  const columnas = salida?.trim().split('\n').pop()?.split(/\s+/);
  const kb = Number(columnas?.[3]);
  return Number.isFinite(kb) ? kb * 1024 : null;
}
