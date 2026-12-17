/**
 * Huella de la PC para la licencia: placa madre, procesador y disco principal.
 *
 * Cada componente se envía como SHA-256: el servidor nunca recibe números de serie en claro.
 * En Windows se consulta WMI con wmic (cinco consultas en paralelo, menos de un segundo) y, si no
 * está (Windows 11 reciente), con Windows PowerShell (Get-WmiObject, PowerShell 2 a 5.1): las dos
 * leen las mismas propiedades, así que dan la misma huella (la CI lo comprueba en Windows). Con
 * PowerShell solo, la pantalla «Verificando la licencia…» tardaba de 4 a 10 s (etapa 11).
 * Valores genéricos de fábrica ("To be filled by O.E.M.") se descartan. Si la placa no informa
 * un identificador útil se usa el MachineGuid de Windows.
 */
import { createHash } from 'crypto';
import fs from 'fs';
import os from 'os';

import type { HuellaPc } from '../modules/licencia/documento';
import { argumentosPowershell, ejecutarConsola, leerValores } from './consola';

const GENERICOS = new Set([
  '',
  'NONE',
  '0',
  'DEFAULT STRING',
  'TO BE FILLED BY O.E.M.',
  'SYSTEM SERIAL NUMBER',
  'NOT APPLICABLE',
  'NOT SPECIFIED',
  '00000000-0000-0000-0000-000000000000',
  'FFFFFFFF-FFFF-FFFF-FFFF-FFFFFFFFFFFF',
  '03000200-0400-0500-0006-000700080009',
]);

export function hashComponente(tipo: 'placa' | 'cpu' | 'disco', valor: string | null | undefined): string | null {
  const limpio = (valor ?? '').trim().toUpperCase();
  if (GENERICOS.has(limpio)) return null;
  return createHash('sha256').update(`kiosquito-huella-v1|${tipo}|${limpio}`).digest('hex');
}

const SCRIPT_WINDOWS = [
  "$ErrorActionPreference = 'SilentlyContinue'",
  '$p = (Get-WmiObject Win32_ComputerSystemProduct).UUID',
  '$b = (Get-WmiObject Win32_BaseBoard).SerialNumber',
  '$c = (Get-WmiObject Win32_Processor | Select-Object -First 1).ProcessorId',
  '$d = (Get-WmiObject Win32_DiskDrive | Where-Object { $_.Index -eq 0 } | Select-Object -First 1).SerialNumber',
  "$g = (Get-ItemProperty 'HKLM:\\SOFTWARE\\Microsoft\\Cryptography').MachineGuid",
  'Write-Output "placa=$p"',
  'Write-Output "base=$b"',
  'Write-Output "cpu=$c"',
  'Write-Output "disco=$d"',
  'Write-Output "guid=$g"',
].join('; ');

/** Valores crudos con PowerShell (respaldo de wmic). */
export async function valoresPorPowershell(): Promise<Record<string, string>> {
  return leerValores(await ejecutarConsola('powershell.exe', argumentosPowershell(SCRIPT_WINDOWS), 30_000));
}

/** Primer valor de `wmic <alias> ... get <Propiedad> /value` (como Select-Object -First 1). */
async function wmic(argumentos: string[], propiedad: string): Promise<string | null | undefined> {
  const salida = await ejecutarConsola('wmic', [...argumentos, 'get', propiedad, '/value'], 15_000);
  if (salida === null) return undefined;
  for (const linea of salida.split(/\r*\n/)) {
    if (linea.startsWith(`${propiedad}=`)) return linea.slice(propiedad.length + 1).trim();
  }
  return null;
}

/** Valores crudos con wmic, o null si wmic no está o no responde. */
export async function valoresPorWmic(): Promise<Record<string, string> | null> {
  const [placa, base, cpu, disco, guid] = await Promise.all([
    wmic(['csproduct'], 'UUID'),
    wmic(['baseboard'], 'SerialNumber'),
    wmic(['cpu'], 'ProcessorId'),
    wmic(['diskdrive', 'where', 'Index=0'], 'SerialNumber'),
    ejecutarConsola('reg', ['query', 'HKLM\\SOFTWARE\\Microsoft\\Cryptography', '/v', 'MachineGuid'], 15_000),
  ]);
  if (placa === undefined) return null;
  const guidLeido = /MachineGuid\s+REG_SZ\s+(\S+)/i.exec(guid ?? '')?.[1];
  return { placa: placa ?? '', base: base ?? '', cpu: cpu ?? '', disco: disco ?? '', guid: guidLeido ?? '' };
}

export function huellaDeValores(v: Record<string, string>): HuellaPc {
  return {
    placa: hashComponente('placa', v.placa) ?? hashComponente('placa', v.base) ?? hashComponente('placa', v.guid),
    cpu: hashComponente('cpu', v.cpu),
    disco: hashComponente('disco', v.disco),
  };
}

export async function huellaDeWindows(): Promise<HuellaPc> {
  return huellaDeValores((await valoresPorWmic()) ?? (await valoresPorPowershell()));
}

/** Linux y macOS: solo para desarrollo y pruebas (los instaladores son de Windows). */
function huellaDeDesarrollo(): HuellaPc {
  let maquina: string;
  try {
    maquina = fs.readFileSync('/etc/machine-id', 'utf8');
  } catch {
    maquina = os.hostname();
  }
  return {
    placa: hashComponente('placa', maquina),
    cpu: hashComponente('cpu', os.cpus()[0]?.model ?? ''),
    disco: hashComponente('disco', os.hostname()),
  };
}

/** Huella simulada para pruebas: "pc1" o "pc1;disco=otro" (cambia un componente). */
export function huellaSimulada(texto: string): HuellaPc {
  const [pc, ...cambios] = texto.split(';');
  const valores: Record<string, string> = { placa: `${pc}-placa`, cpu: `${pc}-cpu`, disco: `${pc}-disco` };
  for (const cambio of cambios) {
    const [clave, valor] = cambio.split('=');
    if (clave && valor !== undefined) valores[clave] = valor;
  }
  return {
    placa: hashComponente('placa', valores.placa),
    cpu: hashComponente('cpu', valores.cpu),
    disco: hashComponente('disco', valores.disco),
  };
}

export function obtenerHuella(): Promise<HuellaPc> {
  return process.platform === 'win32' ? huellaDeWindows() : Promise.resolve(huellaDeDesarrollo());
}
