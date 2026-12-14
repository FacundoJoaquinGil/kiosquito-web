import { z } from 'zod';

import type { Canal } from './canales';
import type { Resultado } from './errores';

/* ------------------------------------------------------------------ */
/* Roles y acceso                                                      */
/* ------------------------------------------------------------------ */

export const ROLES = ['OWNER', 'EMPLOYEE'] as const;
export type Rol = (typeof ROLES)[number];

/**
 * Quién puede invocar un canal.
 * - 'publico': sin sesión (pantalla de inicio, diagnóstico).
 * - lista de roles: requiere sesión con alguno de esos roles.
 */
export type Acceso = 'publico' | readonly Rol[];

/* ------------------------------------------------------------------ */
/* Tipos de datos de cada canal                                        */
/* ------------------------------------------------------------------ */

export interface InfoSistema {
  version: string;
  variante: 'moderno' | 'clasico';
  versiones: { electron: string; chrome: string; node: string; sqlite: string };
  plataforma: { sistema: string; release: string; arquitectura: string; memoriaTotalMb: number };
  base: { versionEsquema: number; cierreAnteriorLimpio: boolean; ruta: string };
  arranqueMs: number;
}

/** Entrada y salida de cada canal. Es la fuente de verdad de los tipos de la API. */
export interface MapaApi {
  'sistema:info': { entrada: void; salida: InfoSistema };
}

/* ------------------------------------------------------------------ */
/* Contratos en tiempo de ejecución                                    */
/* ------------------------------------------------------------------ */

export interface Contrato<E> {
  entrada: z.ZodType<E>;
  acceso: Acceso;
}

/** Esquemas que el proceso principal aplica a cada mensaje antes de tocar un servicio. */
export const CONTRATOS: { [C in Canal]: Contrato<MapaApi[C]['entrada']> } = {
  'sistema:info': { entrada: z.undefined(), acceso: 'publico' },
};

/* ------------------------------------------------------------------ */
/* Forma de window.kiosquito                                           */
/* ------------------------------------------------------------------ */

type ModuloDe<C> = C extends `${infer M}:${string}` ? M : never;
type AccionDe<C, M extends string> = C extends `${M}:${infer A}` ? A : never;

type Funcion<C extends Canal> = MapaApi[C]['entrada'] extends void
  ? () => Promise<Resultado<MapaApi[C]['salida']>>
  : (entrada: MapaApi[C]['entrada']) => Promise<Resultado<MapaApi[C]['salida']>>;

export type ApiKiosquito = {
  [M in ModuloDe<Canal>]: {
    [A in AccionDe<Canal, M>]: `${M}:${A}` extends Canal ? Funcion<`${M}:${A}`> : never;
  };
};
