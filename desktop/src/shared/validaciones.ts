/**
 * Validaciones de datos argentinos, compartidas por la interfaz (aviso inmediato)
 * y por el proceso principal (control definitivo).
 */

const PESOS_CUIT = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];

/** Deja solo los dígitos: "20-12345678-6" → "20123456786". */
export function soloDigitos(texto: string): string {
  return texto.replace(/\D/g, '');
}

/** CUIT/CUIL válido: 11 dígitos con dígito verificador correcto (módulo 11). */
export function esCuitValido(texto: string): boolean {
  const digitos = soloDigitos(texto);
  if (digitos.length !== 11) return false;
  const numeros = [...digitos].map(Number);
  const suma = PESOS_CUIT.reduce((total, peso, indice) => total + peso * (numeros[indice] ?? 0), 0);
  const resto = 11 - (suma % 11);
  const verificador = resto === 11 ? 0 : resto === 10 ? 9 : resto;
  return verificador === numeros[10];
}

/** Formato de presentación: "20-12345678-6". */
export function formatearCuit(texto: string): string {
  const d = soloDigitos(texto);
  return d.length === 11 ? `${d.slice(0, 2)}-${d.slice(2, 10)}-${d.slice(10)}` : texto;
}

/** Largos mínimos de contraseña. La del empleado es corta a propósito: se escribe a diario en el mostrador. */
export const MINIMO_CONTRASENA = { OWNER: 8, EMPLOYEE: 4 } as const;
export const MAXIMO_CONTRASENA = 128;
