import { z } from 'zod';

import type { Canal } from './canales';
import type { Resultado } from './errores';
import { MAXIMO_CONTRASENA, MINIMO_CONTRASENA, esCuitValido } from './validaciones';

/* ------------------------------------------------------------------ */
/* Roles y acceso                                                      */
/* ------------------------------------------------------------------ */

export const ROLES = ['OWNER', 'EMPLOYEE'] as const;
export type Rol = (typeof ROLES)[number];

/**
 * Quién puede invocar un canal.
 * - 'publico': sin sesión (asistente inicial, ingreso, diagnóstico).
 * - lista de roles: requiere sesión con alguno de esos roles.
 */
export type Acceso = 'publico' | readonly Rol[];

const SOLO_PROPIETARIO = ['OWNER'] as const;
const CUALQUIER_SESION = ['OWNER', 'EMPLOYEE'] as const;

/* ------------------------------------------------------------------ */
/* Esquemas reutilizables                                              */
/* ------------------------------------------------------------------ */

const textoObligatorio = (maximo: number) => z.string().trim().min(1, 'Este dato es obligatorio').max(maximo);
const textoOpcional = (maximo: number) =>
  z
    .string()
    .trim()
    .max(maximo)
    .transform((valor) => (valor === '' ? null : valor))
    .nullable();

const contrasena = (rol: Rol) =>
  z
    .string()
    .min(MINIMO_CONTRASENA[rol], `Debe tener al menos ${MINIMO_CONTRASENA[rol]} caracteres`)
    .max(MAXIMO_CONTRASENA);

export const esquemaDatosComercio = z.object({
  nombre: textoObligatorio(100),
  propietario: textoObligatorio(100),
  cuit: textoOpcional(13).refine((valor) => valor === null || esCuitValido(valor), 'El CUIT no es válido'),
  direccion: textoOpcional(150),
  telefono: textoOpcional(30),
});

export type DatosComercio = z.output<typeof esquemaDatosComercio>;
export type DatosComercioEntrada = z.input<typeof esquemaDatosComercio>;

export const esquemaConfiguracionInicial = z
  .object({
    comercio: esquemaDatosComercio,
    contrasenaPropietario: contrasena('OWNER'),
    contrasenaEmpleado: contrasena('EMPLOYEE'),
  })
  .refine((datos) => datos.contrasenaPropietario !== datos.contrasenaEmpleado, {
    message: 'Las contraseñas del propietario y del empleado tienen que ser distintas',
    path: ['contrasenaEmpleado'],
  });

export type ConfiguracionInicial = z.input<typeof esquemaConfiguracionInicial>;

export const esquemaInicioSesion = z.object({
  rol: z.enum(ROLES),
  contrasena: z.string().min(1).max(MAXIMO_CONTRASENA),
});

export const esquemaCambioContrasena = z.discriminatedUnion('rol', [
  z.object({ rol: z.literal('OWNER'), actual: z.string().min(1).max(MAXIMO_CONTRASENA), nueva: contrasena('OWNER') }),
  z.object({ rol: z.literal('EMPLOYEE'), nueva: contrasena('EMPLOYEE') }),
]);

export type CambioContrasena = z.input<typeof esquemaCambioContrasena>;

export const esquemaNuevoCodigo = z.object({ contrasena: z.string().min(1).max(MAXIMO_CONTRASENA) });

export const esquemaRecuperacion = z.object({
  codigo: z.string().trim().min(1).max(64),
  nueva: contrasena('OWNER'),
});

/* ------------------------------------------------------------------ */
/* Tipos de salida                                                     */
/* ------------------------------------------------------------------ */

export interface InfoSistema {
  version: string;
  variante: 'moderno' | 'clasico';
  versiones: { electron: string; chrome: string; node: string; sqlite: string };
  plataforma: { sistema: string; release: string; arquitectura: string; memoriaTotalMb: number };
  base: { versionEsquema: number; cierreAnteriorLimpio: boolean; ruta: string };
  arranqueMs: number;
}

export interface Perfil {
  configurado: boolean;
  rol: Rol | null;
  /** Nombre de quien inició sesión: el del propietario o "Empleado". */
  nombre: string | null;
  comercio: string | null;
}

/** Código de recuperación del propietario: se muestra una sola vez y no se guarda legible. */
export interface CodigoRecuperacion {
  codigoRecuperacion: string;
}

/** Entrada y salida de cada canal. Es la fuente de verdad de los tipos de la API. */
export interface MapaApi {
  'sistema:info': { entrada: void; salida: InfoSistema };
  'comercio:estado': { entrada: void; salida: { configurado: boolean } };
  'comercio:configurar': { entrada: ConfiguracionInicial; salida: CodigoRecuperacion };
  'comercio:obtener': { entrada: void; salida: DatosComercio };
  'comercio:actualizar': { entrada: DatosComercioEntrada; salida: DatosComercio };
  'acceso:perfil': { entrada: void; salida: Perfil };
  'acceso:iniciarSesion': { entrada: z.input<typeof esquemaInicioSesion>; salida: Perfil };
  'acceso:cerrarSesion': { entrada: void; salida: Perfil };
  'acceso:cambiarContrasena': { entrada: CambioContrasena; salida: null };
  'acceso:recuperar': { entrada: z.input<typeof esquemaRecuperacion>; salida: CodigoRecuperacion };
  'acceso:nuevoCodigo': { entrada: z.input<typeof esquemaNuevoCodigo>; salida: CodigoRecuperacion };
}

/* ------------------------------------------------------------------ */
/* Contratos en tiempo de ejecución                                    */
/* ------------------------------------------------------------------ */

export interface Contrato {
  entrada: z.ZodType;
  acceso: Acceso;
}

const sinEntrada = z.undefined();

/** Esquemas que el proceso principal aplica a cada mensaje antes de tocar un servicio. */
export const CONTRATOS = {
  'sistema:info': { entrada: sinEntrada, acceso: 'publico' },
  'comercio:estado': { entrada: sinEntrada, acceso: 'publico' },
  'comercio:configurar': { entrada: esquemaConfiguracionInicial, acceso: 'publico' },
  'comercio:obtener': { entrada: sinEntrada, acceso: SOLO_PROPIETARIO },
  'comercio:actualizar': { entrada: esquemaDatosComercio, acceso: SOLO_PROPIETARIO },
  'acceso:perfil': { entrada: sinEntrada, acceso: 'publico' },
  'acceso:iniciarSesion': { entrada: esquemaInicioSesion, acceso: 'publico' },
  'acceso:cerrarSesion': { entrada: sinEntrada, acceso: CUALQUIER_SESION },
  'acceso:cambiarContrasena': { entrada: esquemaCambioContrasena, acceso: SOLO_PROPIETARIO },
  'acceso:recuperar': { entrada: esquemaRecuperacion, acceso: 'publico' },
  'acceso:nuevoCodigo': { entrada: esquemaNuevoCodigo, acceso: SOLO_PROPIETARIO },
} as const satisfies { [C in Canal]: Contrato };

/** Lo que recibe el servicio: la entrada ya validada y transformada por el esquema. */
export type EntradaValidada<C extends Canal> = z.output<(typeof CONTRATOS)[C]['entrada']>;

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
