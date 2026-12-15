/**
 * Huella de la PC: tres componentes (placa madre, procesador, disco principal), cada uno como
 * SHA-256 calculado en la PC. El servidor nunca recibe los números de serie en claro.
 * Es la misma PC si coinciden al menos 2 de los 3 (decidido el 15/12/2026): reinstalar Windows o
 * cambiar el disco no exige otra licencia; cambiar la placa madre y otro componente, sí.
 */
import { z } from 'zod';

const componente = z
  .string()
  .regex(/^[0-9a-f]{64}$/)
  .nullable();

export const esquemaHuella = z
  .object({ placa: componente, cpu: componente, disco: componente })
  .refine((h) => [h.placa, h.cpu, h.disco].filter((c) => c !== null).length >= 2, 'Huella insuficiente');

export type Huella = { placa: string | null; cpu: string | null; disco: string | null };

export const COINCIDENCIAS_MISMA_PC = 2;

export function coincidencias(a: Huella, b: Huella): number {
  return (['placa', 'cpu', 'disco'] as const).filter((k) => a[k] !== null && a[k] === b[k]).length;
}

export function esMismaPc(a: Huella, b: Huella): boolean {
  return coincidencias(a, b) >= COINCIDENCIAS_MISMA_PC;
}
