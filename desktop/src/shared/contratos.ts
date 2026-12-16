import { z } from 'zod';

import type { Canal } from './canales';
import type {
  Categoria,
  MotivoAjuste,
  MovimientoCaja,
  MovimientoRegistro,
  MovimientoStock,
  Producto,
  ResumenDelDia,
  ResumenVenta,
  SesionCaja,
  Venta,
  Devolucion,
  DevolucionListada,
  EstadisticasPeriodo,
  EstadoDisco,
  EstadoRespaldos,
  InfoCopia,
  RespaldoRegistrado,
  EstadoLicencia,
  EstadoActualizaciones,
  EstadoMedicion,
} from './modelos';
import { METODOS_PAGO, MOTIVOS_AJUSTE } from './modelos';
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
/* Productos, categorías y stock                                       */
/* ------------------------------------------------------------------ */

/** Tope de cantidades: 100 millones de unidades o kilos. Evita desbordes y errores de tipeo groseros. */
export const MAXIMO_MILESIMAS = 100_000_000_000;
/** Tope de precios: $ 100.000 millones. */
export const MAXIMO_CENTAVOS = 10_000_000_000_000;

const id = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
const milesimas = z.number().int().min(0).max(MAXIMO_MILESIMAS);
const milesimasPositivas = z.number().int().positive().max(MAXIMO_MILESIMAS);
const unidadVenta = z.enum(['UNIDAD', 'KG']);

/** Códigos: letras, números y . _ - / (lo que escribe un lector de códigos o un código interno). */
const codigoProducto = z
  .string()
  .trim()
  .max(32)
  .refine((valor) => valor === '' || /^[0-9A-Za-z._\-/]+$/.test(valor), 'Solo letras, números y . _ - /')
  .transform((valor) => (valor === '' ? null : valor))
  .nullable();

const camposProducto = {
  nombre: textoObligatorio(80),
  /** Vacío o null: se genera un código interno. */
  codigo: codigoProducto,
  descripcion: textoOpcional(200),
  categoriaId: id.nullable(),
  unidadVenta,
  precioCentavos: z.number().int().positive().max(MAXIMO_CENTAVOS),
  stockMinimoMilesimas: milesimas.nullable(),
};

export const esquemaNuevoProducto = z.object({ ...camposProducto, stockInicialMilesimas: milesimas });
export const esquemaEdicionProducto = z.object({ ...camposProducto, id, activo: z.boolean() });
export type NuevoProducto = z.input<typeof esquemaNuevoProducto>;
export type EdicionProducto = z.input<typeof esquemaEdicionProducto>;

const nombreCategoria = textoObligatorio(40);
const nota = textoOpcional(150);

export const esquemaIngreso = z.object({ productoId: id, cantidadMilesimas: milesimasPositivas, nota });

const motivosDiferencia = Object.keys(MOTIVOS_AJUSTE).filter((m) => m !== 'CONTEO') as [
  Exclude<MotivoAjuste, 'CONTEO'>,
  ...Exclude<MotivoAjuste, 'CONTEO'>[],
];

export const esquemaAjuste = z.discriminatedUnion('modo', [
  /** Se contó la mercadería: el stock pasa a ser el contado. */
  z.object({ modo: z.literal('CONTEO'), productoId: id, stockRealMilesimas: milesimas, nota }),
  /** Se suma o se resta una cantidad por un motivo. */
  z
    .object({
      modo: z.literal('DIFERENCIA'),
      productoId: id,
      cantidadMilesimas: z.number().int().min(-MAXIMO_MILESIMAS).max(MAXIMO_MILESIMAS).refine((v) => v !== 0, 'No puede ser cero'),
      motivo: z.enum(motivosDiferencia),
      nota,
    })
    .refine((ajuste) => ajuste.motivo !== 'OTRO' || ajuste.nota !== null, {
      message: 'Explicá el motivo',
      path: ['nota'],
    }),
]);
export type Ajuste = z.input<typeof esquemaAjuste>;

export const esquemaCorreccion = z.object({
  movimientoId: id,
  /** Cuánto debió ser el movimiento. 0 anula un ingreso cargado por error. */
  cantidadCorrectaMilesimas: z.number().int().min(-MAXIMO_MILESIMAS).max(MAXIMO_MILESIMAS),
  motivo: textoObligatorio(150),
});

export const esquemaConsultaMovimientos = z.object({
  productoId: id,
  /** Para paginar hacia atrás: movimientos con id menor a este. */
  antesDe: id.optional(),
  limite: z.number().int().min(1).max(100).default(30),
});

export interface PaginaMovimientos {
  movimientos: MovimientoStock[];
  hayMas: boolean;
}

/* ------------------------------------------------------------------ */
/* Caja                                                                */
/* ------------------------------------------------------------------ */

const importePositivo = z.number().int().positive().max(MAXIMO_CENTAVOS);

export const esquemaApertura = z.object({
  montoInicialCentavos: z.number().int().min(0).max(MAXIMO_CENTAVOS),
  nota: textoOpcional(150),
});

export const esquemaMovimientoCaja = z.object({
  tipo: z.enum(['INGRESO', 'EGRESO']),
  importeCentavos: importePositivo,
  descripcion: textoObligatorio(150),
});

export const esquemaCierre = z.object({
  contadoCentavos: z.number().int().min(0).max(MAXIMO_CENTAVOS),
  nota: textoOpcional(150),
});

export const esquemaConsultaCaja = z.object({
  sesionId: id,
  antesDe: id.optional(),
  limite: z.number().int().min(1).max(200).default(50),
});

export const esquemaHistorialCaja = z.object({
  antesDe: id.optional(),
  limite: z.number().int().min(1).max(100).default(20),
});

export interface PaginaMovimientosCaja {
  movimientos: MovimientoCaja[];
  hayMas: boolean;
}

export interface PaginaSesionesCaja {
  sesiones: SesionCaja[];
  hayMas: boolean;
}

/* ------------------------------------------------------------------ */
/* Ventas                                                              */
/* ------------------------------------------------------------------ */

export const MAXIMO_ITEMS_VENTA = 200;

export const esquemaVenta = z.object({
  /** La genera la pantalla al empezar cada venta: un doble clic o un reintento no la duplica. */
  claveIdempotencia: z
    .string()
    .min(8)
    .max(64)
    .regex(/^[A-Za-z0-9-]+$/),
  items: z
    .array(z.object({ productoId: id, cantidadMilesimas: milesimasPositivas }))
    .min(1)
    .max(MAXIMO_ITEMS_VENTA),
  metodoPago: z.enum(METODOS_PAGO),
  /** Solo efectivo, opcional: para calcular el vuelto. */
  pagaConCentavos: z.number().int().min(0).max(MAXIMO_CENTAVOS).nullable(),
  /**
   * Total que vio el cliente en pantalla. El servicio calcula el suyo con los precios
   * guardados; si no coinciden (precio cambiado), rechaza la venta en lugar de cobrar otro importe.
   */
  totalEsperadoCentavos: z.number().int().positive().max(MAXIMO_CENTAVOS),
});
export type NuevaVenta = z.input<typeof esquemaVenta>;

export const esquemaListadoVentas = z.object({
  antesDe: id.optional(),
  limite: z.number().int().min(1).max(100).default(30),
  /** Solo ventas desde esta fecha ISO (el empleado ve solo las de hoy). */
  desde: z.string().datetime().optional(),
});

export interface PaginaVentas {
  ventas: ResumenVenta[];
  hayMas: boolean;
}

/* ------------------------------------------------------------------ */
/* Cancelaciones y devoluciones                                        */
/* ------------------------------------------------------------------ */

const claveIdempotencia = z
  .string()
  .min(8)
  .max(64)
  .regex(/^[A-Za-z0-9-]+$/);

export const esquemaDevolucion = z.discriminatedUnion('tipo', [
  /** Anula la venta entera: todo vuelve al stock y se reintegra el total. */
  z.object({
    tipo: z.literal('CANCELACION'),
    claveIdempotencia,
    ventaId: id,
    motivo: textoObligatorio(150),
    /** Solo tarjeta o transferencia: si el dinero ya se le devolvió al cliente. */
    reintegroEntregado: z.boolean(),
  }),
  /** Devuelve parte o todo, por ítem. */
  z.object({
    tipo: z.literal('DEVOLUCION'),
    claveIdempotencia,
    ventaId: id,
    items: z
      .array(z.object({ itemVentaId: id, cantidadMilesimas: milesimasPositivas, reponerStock: z.boolean() }))
      .min(1)
      .max(MAXIMO_ITEMS_VENTA),
    motivo: textoObligatorio(150),
    reintegroEntregado: z.boolean(),
  }),
]);
export type NuevaDevolucion = z.input<typeof esquemaDevolucion>;

export const esquemaListadoDevoluciones = z.object({
  /** Solo las que hizo este rol. */
  rol: z.enum(ROLES).optional(),
  antesDe: id.optional(),
  limite: z.number().int().min(1).max(100).default(20),
});

export interface PaginaDevoluciones {
  devoluciones: DevolucionListada[];
  hayMas: boolean;
}

export interface ResultadoDevolucion {
  venta: Venta;
  devolucion: Devolucion;
}

/* ------------------------------------------------------------------ */
/* Estadísticas                                                        */
/* ------------------------------------------------------------------ */

export const MAXIMO_DIAS_PERIODO = 366;

/** Día local AAAA-MM-DD que existe en el calendario. */
const fechaLocal = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((texto) => {
    const [anio, mes, dia] = texto.split('-').map(Number) as [number, number, number];
    const fecha = new Date(anio, mes - 1, dia);
    return fecha.getFullYear() === anio && fecha.getMonth() === mes - 1 && fecha.getDate() === dia;
  }, 'Fecha inexistente');

export function diasEntre(desde: string, hasta: string): number {
  const [a1, m1, d1] = desde.split('-').map(Number) as [number, number, number];
  const [a2, m2, d2] = hasta.split('-').map(Number) as [number, number, number];
  return Math.round((Date.UTC(a2, m2 - 1, d2) - Date.UTC(a1, m1 - 1, d1)) / 86_400_000) + 1;
}

export const esquemaPeriodo = z
  .object({ desde: fechaLocal, hasta: fechaLocal })
  .refine((p) => p.desde <= p.hasta, { message: 'El período empieza después de terminar', path: ['hasta'] })
  .refine((p) => diasEntre(p.desde, p.hasta) <= MAXIMO_DIAS_PERIODO, {
    message: `El período puede tener hasta ${MAXIMO_DIAS_PERIODO} días`,
    path: ['hasta'],
  });

/* ------------------------------------------------------------------ */
/* Tipos de salida                                                     */
/* ------------------------------------------------------------------ */

/* ------------------------------------------------------------------ */
/* Copias de seguridad                                                 */
/* ------------------------------------------------------------------ */

/** La contraseña de las copias protege archivos que pueden salir de la PC: más larga que la de ingreso. */
export const MINIMO_CONTRASENA_COPIAS = 10;

const contrasenaCopias = z
  .string()
  .min(MINIMO_CONTRASENA_COPIAS, `Debe tener al menos ${MINIMO_CONTRASENA_COPIAS} caracteres`)
  .max(MAXIMO_CONTRASENA);
/** Contraseña de las copias o clave de recuperación: el servicio reconoce cuál es. */
const credencialCopias = z.string().min(1, 'Escribí la contraseña de las copias o la clave de recuperación').max(200);

export const esquemaConfigurarRespaldos = z.object({ contrasena: contrasenaCopias });
export const esquemaAjustesRespaldos = z
  .object({ automatico: z.boolean().optional(), quitarCarpeta: z.literal(true).optional() })
  .refine((d) => d.automatico !== undefined || d.quitarCarpeta !== undefined, 'Sin cambios');
export const esquemaCambioContrasenaCopias = z.object({ credencial: credencialCopias, nueva: contrasenaCopias });
export const esquemaNuevaClaveCopias = z.object({ contrasena: credencialCopias });
export const esquemaRestaurar = z.object({ credencial: credencialCopias });

/* ------------------------------------------------------------------ */
/* Licencia                                                            */
/* ------------------------------------------------------------------ */

export const esquemaActivarLicencia = z.object({ clave: z.string().trim().min(1, 'Escribí la clave de licencia').max(60) });
export const esquemaProbar = z.object({
  email: z
    .string()
    .trim()
    .toLowerCase()
    .max(200)
    .regex(/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/, 'Escribí un email válido'),
});

export const esquemaTiempoInterfaz = z.object({
  operacion: z.enum(['busqueda', 'carga-venta']),
  ms: z.number().min(0).max(600_000),
});
export const esquemaCargaMedicion = z.object({ cantidad: z.number().int().min(1).max(20_000) });
export const esquemaJornada = z.object({ ventas: z.number().int().min(1).max(2_000) });

export interface ClaveRecuperacionCopias {
  claveRecuperacion: string;
}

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
  'categorias:listar': { entrada: void; salida: Categoria[] };
  'categorias:crear': { entrada: { nombre: string }; salida: Categoria };
  'categorias:renombrar': { entrada: { id: number; nombre: string }; salida: Categoria };
  'categorias:eliminar': { entrada: { id: number }; salida: null };
  'productos:listar': { entrada: void; salida: Producto[] };
  'productos:crear': { entrada: NuevoProducto; salida: Producto };
  'productos:actualizar': { entrada: EdicionProducto; salida: Producto };
  'productos:eliminar': { entrada: { id: number }; salida: { resultado: 'ELIMINADO' | 'DADO_DE_BAJA' } };
  'productos:restaurar': { entrada: { id: number }; salida: Producto };
  'stock:movimientos': { entrada: z.input<typeof esquemaConsultaMovimientos>; salida: PaginaMovimientos };
  'stock:ingresar': { entrada: z.input<typeof esquemaIngreso>; salida: Producto };
  'stock:ajustar': { entrada: Ajuste; salida: Producto };
  'stock:corregir': { entrada: z.input<typeof esquemaCorreccion>; salida: Producto };
  'caja:estado': { entrada: void; salida: { sesion: SesionCaja | null } };
  'caja:abrir': { entrada: z.input<typeof esquemaApertura>; salida: SesionCaja };
  'caja:registrar': { entrada: z.input<typeof esquemaMovimientoCaja>; salida: SesionCaja };
  'caja:cerrar': { entrada: z.input<typeof esquemaCierre>; salida: SesionCaja };
  'caja:movimientos': { entrada: z.input<typeof esquemaConsultaCaja>; salida: PaginaMovimientosCaja };
  'caja:historial': { entrada: z.input<typeof esquemaHistorialCaja>; salida: PaginaSesionesCaja };
  'caja:movimientosDelDia': { entrada: void; salida: MovimientoRegistro[] };
  'ventas:registrar': { entrada: NuevaVenta; salida: Venta };
  'ventas:listar': { entrada: z.input<typeof esquemaListadoVentas>; salida: PaginaVentas };
  'ventas:obtener': { entrada: { id: number }; salida: Venta };
  'ventas:resumenDelDia': { entrada: void; salida: ResumenDelDia };
  'registro:delDia': { entrada: void; salida: MovimientoRegistro[] };
  'devoluciones:registrar': { entrada: NuevaDevolucion; salida: ResultadoDevolucion };
  'devoluciones:marcarEntregado': { entrada: { devolucionId: number }; salida: Venta };
  'devoluciones:listar': { entrada: z.input<typeof esquemaListadoDevoluciones>; salida: PaginaDevoluciones };
  'reportes:periodo': { entrada: z.input<typeof esquemaPeriodo>; salida: EstadisticasPeriodo };
  'respaldos:estado': { entrada: void; salida: EstadoRespaldos };
  'respaldos:configurar': { entrada: z.input<typeof esquemaConfigurarRespaldos>; salida: ClaveRecuperacionCopias };
  'respaldos:elegirCarpeta': { entrada: void; salida: EstadoRespaldos | null };
  'respaldos:ajustar': { entrada: z.input<typeof esquemaAjustesRespaldos>; salida: EstadoRespaldos };
  'respaldos:crear': { entrada: void; salida: RespaldoRegistrado };
  'respaldos:cambiarContrasena': { entrada: z.input<typeof esquemaCambioContrasenaCopias>; salida: null };
  'respaldos:nuevaClave': { entrada: z.input<typeof esquemaNuevaClaveCopias>; salida: ClaveRecuperacionCopias };
  'respaldos:elegirArchivo': { entrada: void; salida: InfoCopia | null };
  'respaldos:restaurar': { entrada: z.input<typeof esquemaRestaurar>; salida: { reinicio: true } };
  'sistema:disco': { entrada: void; salida: EstadoDisco };
  'licencia:estado': { entrada: void; salida: EstadoLicencia };
  'licencia:activar': { entrada: z.input<typeof esquemaActivarLicencia>; salida: EstadoLicencia };
  'licencia:probar': { entrada: z.input<typeof esquemaProbar>; salida: EstadoLicencia };
  'licencia:revisar': { entrada: void; salida: EstadoLicencia };
  'actualizaciones:estado': { entrada: void; salida: EstadoActualizaciones };
  'actualizaciones:buscar': { entrada: void; salida: EstadoActualizaciones };
  'actualizaciones:descargar': { entrada: void; salida: EstadoActualizaciones };
  'actualizaciones:instalar': { entrada: void; salida: EstadoActualizaciones };
  'medicion:estado': { entrada: void; salida: EstadoMedicion };
  'medicion:registrar': { entrada: z.input<typeof esquemaTiempoInterfaz>; salida: null };
  'medicion:cargarProductos': { entrada: z.input<typeof esquemaCargaMedicion>; salida: EstadoMedicion };
  'medicion:simularJornada': { entrada: z.input<typeof esquemaJornada>; salida: EstadoMedicion };
  'medicion:abrirCarpeta': { entrada: void; salida: null };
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
  'categorias:listar': { entrada: sinEntrada, acceso: CUALQUIER_SESION },
  'categorias:crear': { entrada: z.object({ nombre: nombreCategoria }), acceso: SOLO_PROPIETARIO },
  'categorias:renombrar': { entrada: z.object({ id, nombre: nombreCategoria }), acceso: SOLO_PROPIETARIO },
  'categorias:eliminar': { entrada: z.object({ id }), acceso: SOLO_PROPIETARIO },
  'productos:listar': { entrada: sinEntrada, acceso: CUALQUIER_SESION },
  'productos:crear': { entrada: esquemaNuevoProducto, acceso: SOLO_PROPIETARIO },
  'productos:actualizar': { entrada: esquemaEdicionProducto, acceso: SOLO_PROPIETARIO },
  'productos:eliminar': { entrada: z.object({ id }), acceso: SOLO_PROPIETARIO },
  'productos:restaurar': { entrada: z.object({ id }), acceso: SOLO_PROPIETARIO },
  'stock:movimientos': { entrada: esquemaConsultaMovimientos, acceso: CUALQUIER_SESION },
  // Ingreso de mercadería: también el empleado (matriz de permisos aprobada).
  'stock:ingresar': { entrada: esquemaIngreso, acceso: CUALQUIER_SESION },
  'stock:ajustar': { entrada: esquemaAjuste, acceso: SOLO_PROPIETARIO },
  'stock:corregir': { entrada: esquemaCorreccion, acceso: SOLO_PROPIETARIO },
  // Caja: el empleado abre, registra ingresos y egresos y cierra con arqueo (matriz aprobada).
  'caja:estado': { entrada: sinEntrada, acceso: CUALQUIER_SESION },
  'caja:abrir': { entrada: esquemaApertura, acceso: CUALQUIER_SESION },
  'caja:registrar': { entrada: esquemaMovimientoCaja, acceso: CUALQUIER_SESION },
  'caja:cerrar': { entrada: esquemaCierre, acceso: CUALQUIER_SESION },
  // Movimientos de la sesión abierta: ambos. De una sesión cerrada: solo el propietario (lo controla el servicio).
  'caja:movimientos': { entrada: esquemaConsultaCaja, acceso: CUALQUIER_SESION },
  // Historial de cierres: solo el propietario.
  'caja:historial': { entrada: esquemaHistorialCaja, acceso: SOLO_PROPIETARIO },
  'caja:movimientosDelDia': { entrada: sinEntrada, acceso: CUALQUIER_SESION },
  'ventas:registrar': { entrada: esquemaVenta, acceso: CUALQUIER_SESION },
  // El empleado ve las ventas de hoy; el propietario, todas (lo controla el servicio).
  'ventas:listar': { entrada: esquemaListadoVentas, acceso: CUALQUIER_SESION },
  'ventas:obtener': { entrada: z.object({ id }), acceso: CUALQUIER_SESION },
  'ventas:resumenDelDia': { entrada: sinEntrada, acceso: CUALQUIER_SESION },
  // Registro del día: ventas e ingresos/egresos de caja de hoy, para ambos roles.
  'registro:delDia': { entrada: sinEntrada, acceso: CUALQUIER_SESION },
  // Cancelaciones y devoluciones (matriz modificada el 15/12/2026): el empleado, solo de ventas de la
  // caja abierta; el propietario, de cualquier venta. La regla de la caja la controla el servicio.
  'devoluciones:registrar': { entrada: esquemaDevolucion, acceso: CUALQUIER_SESION },
  'devoluciones:marcarEntregado': { entrada: z.object({ devolucionId: id }), acceso: CUALQUIER_SESION },
  // Listado para revisar lo devuelto (por ejemplo, por el empleado): solo el propietario.
  'devoluciones:listar': { entrada: esquemaListadoDevoluciones, acceso: SOLO_PROPIETARIO },
  // Estadísticas: solo el propietario (matriz de permisos aprobada).
  'reportes:periodo': { entrada: esquemaPeriodo, acceso: SOLO_PROPIETARIO },
  // Copias de seguridad: solo el propietario (matriz de permisos aprobada).
  'respaldos:estado': { entrada: sinEntrada, acceso: SOLO_PROPIETARIO },
  'respaldos:configurar': { entrada: esquemaConfigurarRespaldos, acceso: SOLO_PROPIETARIO },
  'respaldos:elegirCarpeta': { entrada: sinEntrada, acceso: SOLO_PROPIETARIO },
  'respaldos:ajustar': { entrada: esquemaAjustesRespaldos, acceso: SOLO_PROPIETARIO },
  'respaldos:crear': { entrada: sinEntrada, acceso: SOLO_PROPIETARIO },
  'respaldos:cambiarContrasena': { entrada: esquemaCambioContrasenaCopias, acceso: SOLO_PROPIETARIO },
  'respaldos:nuevaClave': { entrada: esquemaNuevaClaveCopias, acceso: SOLO_PROPIETARIO },
  // Restaurar: el propietario, o cualquiera en una instalación todavía sin configurar (asistente
  // inicial). Por eso el canal es público y la regla la controla el servicio.
  'respaldos:elegirArchivo': { entrada: sinEntrada, acceso: 'publico' },
  'respaldos:restaurar': { entrada: esquemaRestaurar, acceso: 'publico' },
  // Espacio en disco: ambos roles ven el aviso.
  'sistema:disco': { entrada: sinEntrada, acceso: CUALQUIER_SESION },
  // Licencia: el estado lo ve cualquiera (pantallas sin sesión). Activar y probar: el propietario,
  // o cualquiera antes de configurar el comercio (lo controla el servicio).
  'licencia:estado': { entrada: sinEntrada, acceso: 'publico' },
  'licencia:activar': { entrada: esquemaActivarLicencia, acceso: 'publico' },
  'licencia:probar': { entrada: esquemaProbar, acceso: 'publico' },
  'licencia:revisar': { entrada: sinEntrada, acceso: SOLO_PROPIETARIO },
  // Actualizaciones: nunca se instalan sin que el propietario lo decida (brief, sección 10.10).
  'actualizaciones:estado': { entrada: sinEntrada, acceso: SOLO_PROPIETARIO },
  'actualizaciones:buscar': { entrada: sinEntrada, acceso: SOLO_PROPIETARIO },
  'actualizaciones:descargar': { entrada: sinEntrada, acceso: SOLO_PROPIETARIO },
  'actualizaciones:instalar': { entrada: sinEntrada, acceso: SOLO_PROPIETARIO },
  // Medición (etapa 11): solo hacen algo en la compilación de medición.
  'medicion:estado': { entrada: sinEntrada, acceso: 'publico' },
  'medicion:registrar': { entrada: esquemaTiempoInterfaz, acceso: CUALQUIER_SESION },
  'medicion:cargarProductos': { entrada: esquemaCargaMedicion, acceso: SOLO_PROPIETARIO },
  'medicion:simularJornada': { entrada: esquemaJornada, acceso: SOLO_PROPIETARIO },
  'medicion:abrirCarpeta': { entrada: sinEntrada, acceso: SOLO_PROPIETARIO },
} as const satisfies { [C in Canal]: Contrato };

/**
 * Canales que siguen disponibles con el disco casi lleno: consultas, ingreso al programa y
 * copias de seguridad (sacar una copia a un pendrive es justamente lo que conviene hacer).
 * Todo canal que no esté acá se considera de escritura y se rechaza en ese caso, así un canal
 * nuevo queda protegido por omisión.
 */
export const PERMITIDOS_SIN_ESPACIO: ReadonlySet<Canal> = new Set<Canal>([
  'sistema:info',
  'sistema:disco',
  'comercio:estado',
  'comercio:obtener',
  'acceso:perfil',
  'acceso:iniciarSesion',
  'acceso:cerrarSesion',
  // Solo lee: sin esto, con el disco lleno la pantalla no sabe si puede abrir (etapa 11).
  'licencia:estado',
  'categorias:listar',
  'productos:listar',
  'stock:movimientos',
  'caja:estado',
  'caja:movimientos',
  'caja:historial',
  'caja:movimientosDelDia',
  'ventas:listar',
  'ventas:obtener',
  'ventas:resumenDelDia',
  'registro:delDia',
  'devoluciones:listar',
  'reportes:periodo',
  'respaldos:estado',
  'respaldos:elegirCarpeta',
  'respaldos:ajustar',
  'respaldos:crear',
  'respaldos:elegirArchivo',
  'respaldos:restaurar',
  'actualizaciones:estado',
  'actualizaciones:buscar',
  'medicion:estado',
  'medicion:registrar',
  'medicion:abrirCarpeta',
]);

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
