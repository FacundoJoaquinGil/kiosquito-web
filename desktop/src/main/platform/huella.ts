/**
 * Huella de la PC para la licencia: placa madre, procesador y disco principal.
 *
 * Cada componente se envía como SHA-256: el servidor nunca recibe números de serie en claro.
 * En Windows se consulta WMI con Windows PowerShell (presente desde Windows 7; Get-WmiObject
 * funciona en PowerShell 2 a 5.1). Valores genéricos de fábrica ("To be filled by O.E.M.") se
 * descartan. Si la placa no informa un identificador útil se usa el MachineGuid de Windows.
 */
import { createHash } from 'crypto';
import { execFile } from 'child_process';
import fs from 'fs';
import os from 'os';

import type { HuellaPc } from '../modules/licencia/documento';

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

function powershell(): Promise<Record<string, string>> {
  return new Promise((resolver) => {
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', SCRIPT_WINDOWS],
      { timeout: 30_000, windowsHide: true },
      (_error, salida) => {
        const valores: Record<string, string> = {};
        for (const linea of String(salida ?? '').split(/\r?\n/)) {
          const indice = linea.indexOf('=');
          if (indice > 0) valores[linea.slice(0, indice).trim()] = linea.slice(indice + 1).trim();
        }
        resolver(valores);
      },
    );
  });
}

export async function huellaDeWindows(): Promise<HuellaPc> {
  const v = await powershell();
  return {
    placa: hashComponente('placa', v.placa) ?? hashComponente('placa', v.base) ?? hashComponente('placa', v.guid),
    cpu: hashComponente('cpu', v.cpu),
    disco: hashComponente('disco', v.disco),
  };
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
