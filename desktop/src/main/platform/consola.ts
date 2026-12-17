/**
 * Comandos de consola de Windows (PowerShell, wmic) con un límite de tiempo.
 *
 * La entrada estándar se cierra apenas arranca el proceso: PowerShell y wmic, lanzados con la
 * entrada conectada a una tubería, esperan a que se cierre antes de terminar. En Windows 7 eso
 * los dejaba colgados hasta el límite de tiempo (30 s la huella, 15 s el espacio en disco) y
 * devolvían vacío (medido en la etapa 11, en la máquina virtual de referencia).
 */
import { execFile } from 'child_process';

export function ejecutarConsola(comando: string, argumentos: string[], limiteMs: number): Promise<string | null> {
  return new Promise((resolver) => {
    const proceso = execFile(comando, argumentos, { timeout: limiteMs, windowsHide: true }, (error, salida) =>
      resolver(error ? null : String(salida)),
    );
    proceso.stdin?.end();
  });
}

/** Argumentos de PowerShell para un comando suelto: sin perfil, sin preguntas y sin leer la entrada. */
export function argumentosPowershell(comando: string): string[] {
  return ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-InputFormat', 'None', '-Command', comando];
}

/** Valores de `wmic ... /value` o de líneas `clave=valor`: tolera el \r\r\n que escribe wmic. */
export function leerValores(salida: string | null): Record<string, string> {
  const valores: Record<string, string> = {};
  for (const linea of String(salida ?? '').split(/\r*\n/)) {
    const indice = linea.indexOf('=');
    if (indice > 0) valores[linea.slice(0, indice).trim()] = linea.slice(indice + 1).trim();
  }
  return valores;
}
