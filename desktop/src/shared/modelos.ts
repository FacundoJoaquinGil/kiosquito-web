/**
 * Forma de los datos comerciales tal como viajan entre los servicios y la interfaz.
 * Sigue el modelo de datos aprobado (sección 10.4 del diseño). Cada etapa agrega
 * los contratos IPC que los devuelven.
 */
import type { UnidadVenta } from './dinero';

export interface Producto {
  id: number;
  /** Código interno o de barras, único. El lector de códigos escribe este valor. */
  codigo: string;
  nombre: string;
  descripcion: string | null;
  categoriaId: number | null;
  categoria: string | null;
  unidadVenta: UnidadVenta;
  /** Precio de venta por unidad o por kilo, en centavos. */
  precioCentavos: number;
  /** Saldo de stock: siempre igual a la suma de sus movimientos. */
  stockMilesimas: number;
  /** Debajo de este stock el producto figura como "stock bajo". Null: sin aviso. */
  stockMinimoMilesimas: number | null;
  /** Inactivo: sigue en el stock pero no se ofrece en la venta. */
  activo: boolean;
  /** Dado de baja: tenía historial, así que no se borró. Se puede restaurar. */
  eliminado: boolean;
}

export interface Categoria {
  id: number;
  nombre: string;
  /** Productos (no dados de baja) que la usan. */
  productos: number;
}

export const TIPOS_MOVIMIENTO_STOCK = [
  'INGRESO',
  'AJUSTE_MANUAL',
  'VENTA',
  'CORRECCION',
  'DEVOLUCION',
  'CANCELACION',
] as const;
export type TipoMovimientoStock = (typeof TIPOS_MOVIMIENTO_STOCK)[number];

export const NOMBRE_MOVIMIENTO_STOCK: Record<TipoMovimientoStock, string> = {
  INGRESO: 'Ingreso de mercadería',
  AJUSTE_MANUAL: 'Ajuste',
  VENTA: 'Venta',
  CORRECCION: 'Corrección',
  DEVOLUCION: 'Devolución',
  CANCELACION: 'Cancelación de venta',
};

/** Motivos de ajuste manual. El texto queda guardado en el movimiento. */
export const MOTIVOS_AJUSTE = {
  CONTEO: 'Conteo de stock',
  ROTURA_VENCIMIENTO: 'Rotura o vencimiento',
  CONSUMO_PROPIO: 'Consumo propio',
  ROBO_PERDIDA: 'Robo o pérdida',
  OTRO: 'Otro',
} as const;
export type MotivoAjuste = keyof typeof MOTIVOS_AJUSTE;

export interface MovimientoStock {
  id: number;
  productoId: number;
  tipo: TipoMovimientoStock;
  /** Con signo: positivo entra, negativo sale. */
  cantidadMilesimas: number;
  stockAnteriorMilesimas: number;
  stockResultanteMilesimas: number;
  motivo: string | null;
  /** Para una corrección: el movimiento que corrige. */
  referenciaId: number | null;
  /**
   * Para ingresos y ajustes: la cantidad que vale hoy, después de sus correcciones.
   * Igual a cantidadMilesimas si nunca se corrigió.
   */
  cantidadEfectivaMilesimas: number | null;
  rol: 'OWNER' | 'EMPLOYEE';
  fecha: string;
}

/* ------------------------------------------------------------------ */
/* Caja                                                               */
/* ------------------------------------------------------------------ */

export const TIPOS_MOVIMIENTO_CAJA = [
  'VENTA_EFECTIVO',
  'INGRESO',
  'EGRESO',
  'DEVOLUCION_EFECTIVO',
  'CANCELACION_EFECTIVO',
] as const;
export type TipoMovimientoCaja = (typeof TIPOS_MOVIMIENTO_CAJA)[number];

export const NOMBRE_MOVIMIENTO_CAJA: Record<TipoMovimientoCaja, string> = {
  VENTA_EFECTIVO: 'Venta en efectivo',
  INGRESO: 'Ingreso',
  EGRESO: 'Egreso',
  DEVOLUCION_EFECTIVO: 'Devolución en efectivo',
  CANCELACION_EFECTIVO: 'Cancelación en efectivo',
};

export interface MovimientoCaja {
  id: number;
  sesionId: number;
  tipo: TipoMovimientoCaja;
  /** Con signo: positivo entra a la caja, negativo sale. */
  importeCentavos: number;
  descripcion: string | null;
  referenciaId: number | null;
  rol: 'OWNER' | 'EMPLOYEE';
  fecha: string;
}

/** Totales de una sesión (en vivo si está abierta; congelados al cerrar). */
export interface TotalesCaja {
  ingresosCentavos: number;
  /** En positivo. */
  egresosCentavos: number;
  ventasEfectivoCentavos: number;
  /** Devoluciones y cancelaciones pagadas en efectivo, en positivo. */
  devolucionesCentavos: number;
  /** De esas devoluciones y cancelaciones, las que hizo el empleado (para que el propietario las revise). */
  devolucionesEmpleadoCentavos: number;
  cantidadMovimientos: number;
}

export interface SesionCaja {
  id: number;
  estado: 'ABIERTA' | 'CERRADA';
  abiertaEn: string;
  abiertaPor: 'OWNER' | 'EMPLOYEE';
  montoInicialCentavos: number;
  notaApertura: string | null;
  totales: TotalesCaja;
  /** Monto inicial + movimientos de la sesión. */
  esperadoCentavos: number;
  cerradaEn: string | null;
  cerradaPor: 'OWNER' | 'EMPLOYEE' | null;
  contadoCentavos: number | null;
  /** Contado − esperado: positivo sobra, negativo falta. */
  diferenciaCentavos: number | null;
  notaCierre: string | null;
}

export const METODOS_PAGO = ['EFECTIVO', 'TRANSFERENCIA', 'TARJETA'] as const;
export type MetodoPago = (typeof METODOS_PAGO)[number];

export const NOMBRE_METODO_PAGO: Record<MetodoPago, string> = {
  EFECTIVO: 'Efectivo',
  TRANSFERENCIA: 'Transferencia',
  TARJETA: 'Tarjeta',
};

export const ESTADOS_VENTA = ['COMPLETADA', 'CANCELADA', 'DEVOLUCION_PARCIAL', 'DEVOLUCION_COMPLETA'] as const;
export type EstadoVenta = (typeof ESTADOS_VENTA)[number];

export const NOMBRE_ESTADO_VENTA: Record<EstadoVenta, string> = {
  COMPLETADA: 'Completada',
  CANCELADA: 'Cancelada',
  DEVOLUCION_PARCIAL: 'Devolución parcial',
  DEVOLUCION_COMPLETA: 'Devolución completa',
};

export interface ResumenVenta {
  id: number;
  numero: number;
  /** Fecha y hora ISO-8601. */
  fecha: string;
  /** Descripción corta de los productos ("Coca-Cola 500 ml x2, Alfajor"). */
  detalle: string;
  totalCentavos: number;
  metodoPago: MetodoPago;
  estado: EstadoVenta;
  rol: 'OWNER' | 'EMPLOYEE';
}

export interface ItemVenta {
  id: number;
  productoId: number;
  /** Código, nombre, unidad y precio tal como eran al vender. */
  codigo: string;
  nombre: string;
  unidad: UnidadVenta;
  precioUnitarioCentavos: number;
  cantidadMilesimas: number;
  subtotalCentavos: number;
  cantidadDevueltaMilesimas: number;
  /** Suma de lo reintegrado por este ítem en devoluciones anteriores. */
  importeDevueltoCentavos: number;
}

export const TIPOS_DEVOLUCION = ['CANCELACION', 'DEVOLUCION'] as const;
export type TipoDevolucion = (typeof TIPOS_DEVOLUCION)[number];

export interface ItemDevuelto {
  itemVentaId: number;
  nombre: string;
  unidad: UnidadVenta;
  cantidadMilesimas: number;
  importeCentavos: number;
  reponeStock: boolean;
}

export interface Devolucion {
  id: number;
  ventaId: number;
  tipo: TipoDevolucion;
  motivo: string;
  importeCentavos: number;
  /** El reintegro se hace por el medio de pago de la venta. */
  metodoPago: MetodoPago;
  /** En efectivo siempre true (sale de la caja). En tarjeta o transferencia, lo indica el propietario. */
  reintegroEntregado: boolean;
  reintegroEntregadoEn: string | null;
  items: ItemDevuelto[];
  rol: 'OWNER' | 'EMPLOYEE';
  fecha: string;
}

/** Devolución con el número de la venta, para listados. */
export interface DevolucionListada extends Devolucion {
  numeroVenta: number;
}

export interface Venta extends ResumenVenta {
  items: ItemVenta[];
  devoluciones: Devolucion[];
  /** Total menos lo reintegrado. */
  totalNetoCentavos: number;
  pagaConCentavos: number | null;
  vueltoCentavos: number | null;
  sesionCajaId: number;
}

export interface ResumenDelDia {
  totalVendidoCentavos: number;
  cantidadVentas: number;
  porMetodo: Record<MetodoPago, number>;
}

export type TipoMovimientoRegistro = 'VENTA' | 'INGRESO' | 'EGRESO' | 'DEVOLUCION';

/** Una línea del registro del día: ventas y movimientos manuales de caja. */
export interface MovimientoRegistro {
  id: string;
  tipo: TipoMovimientoRegistro;
  descripcion: string;
  detalle: string;
  fecha: string;
  importeCentavos: number;
}

/* ------------------------------------------------------------------ */
/* Estadísticas básicas (MVP: cifras y tablas; los gráficos son Premium) */
/* ------------------------------------------------------------------ */

export interface TotalesMetodo {
  brutoCentavos: number;
  devueltoCentavos: number;
  netoCentavos: number;
}

export interface VentasDelDia {
  /** Día local, AAAA-MM-DD. */
  fecha: string;
  cantidadVentas: number;
  netoCentavos: number;
}

export interface ProductoVendido {
  productoId: number;
  nombre: string;
  unidad: UnidadVenta;
  /** Vendido en el período menos lo que se devolvió de esas ventas. */
  cantidadMilesimas: number;
  importeCentavos: number;
}

export interface EstadisticasPeriodo {
  desde: string;
  hasta: string;
  /** Ventas del período, aunque después se hayan cancelado. */
  brutoCentavos: number;
  /** Cancelaciones y devoluciones registradas en el período (aunque la venta sea anterior). */
  devueltoCentavos: number;
  netoCentavos: number;
  /** Ventas del período que no se cancelaron. */
  cantidadVentas: number;
  cantidadCanceladas: number;
  cantidadDevoluciones: number;
  /** Neto / ventas; 0 si no hubo ventas. */
  ticketPromedioCentavos: number;
  porMetodo: Record<MetodoPago, TotalesMetodo>;
  porDia: VentasDelDia[];
  masVendidos: ProductoVendido[];
  caja: {
    cierres: number;
    /** Suma de diferencias de los cierres del período (negativo: faltó dinero). */
    diferenciaCentavos: number;
    faltantesCentavos: number;
    sobrantesCentavos: number;
  };
  devolucionesEmpleadoCentavos: number;
}

/* ------------------------------------------------------------------ */
/* Copias de seguridad y disco                                         */
/* ------------------------------------------------------------------ */

export const TIPOS_RESPALDO = ['MANUAL', 'AUTOMATICO', 'PREVIO_RESTAURACION', 'PREVIO_ACTUALIZACION'] as const;
export type TipoRespaldo = (typeof TIPOS_RESPALDO)[number];

/**
 * - OK: copia comprobada en su carpeta definitiva.
 * - PENDIENTE: guardada en esta PC porque la carpeta elegida (pendrive) no estaba; se pasa sola al conectarla.
 * - ERROR: no se pudo hacer (el detalle dice por qué).
 * - ROTADO: copia automática vieja que se reemplazó por una más nueva (queda en el historial).
 */
export type EstadoRespaldo = 'EN_CURSO' | 'OK' | 'PENDIENTE' | 'ERROR' | 'ROTADO';

export interface RespaldoRegistrado {
  id: number;
  tipo: TipoRespaldo;
  iniciadoEn: string;
  estado: EstadoRespaldo;
  /** Nombre del archivo (sin carpeta). */
  archivo: string | null;
  /** Carpeta donde está ahora. */
  carpeta: string | null;
  tamanoBytes: number | null;
  error: string | null;
}

/** OK: sobra espacio. BAJO: conviene liberar. CRITICO: no se registran operaciones nuevas. */
export type NivelDisco = 'OK' | 'BAJO' | 'CRITICO' | 'DESCONOCIDO';

export interface EstadoDisco {
  nivel: NivelDisco;
  libreBytes: number | null;
  baseBytes: number;
}

export interface EstadoRespaldos {
  configurado: boolean;
  /** Carpeta elegida por el propietario (pendrive, disco externo, carpeta sincronizada) o null. */
  carpeta: string | null;
  carpetaDisponible: boolean;
  /** Dónde quedan las copias si no hay carpeta elegida o no está conectada. */
  carpetaInterna: string;
  automatico: boolean;
  enCurso: boolean;
  ultimaCorrecta: string | null;
  pendientes: number;
  ultimas: RespaldoRegistrado[];
  restauracion: { fecha: string; copiaCreada: string; archivo: string } | null;
  disco: EstadoDisco;
}

/** Lo que se muestra de una copia antes de pedir la contraseña. */
export interface InfoCopia {
  archivo: string;
  creada: string;
  tipo: TipoRespaldo;
  comercio: string | null;
  versionApp: string;
  versionEsquema: number;
  tamanoBytes: number;
}

/* ------------------------------------------------------------------ */
/* Licencia                                                            */
/* ------------------------------------------------------------------ */

/**
 * - ACTIVA: licencia de esta PC. PRUEBA: prueba gratis vigente.
 * - SIN_LICENCIA, PRUEBA_VENCIDA, BAJA (dada de baja), OTRA_PC (archivo de otra PC) y
 *   SIN_HUELLA (no se pudo identificar la PC): modo consulta.
 * - MEDICION: compilación de medición (etapa 11), sin licencia y con vencimiento propio.
 */
export type ModoLicencia = 'ACTIVA' | 'PRUEBA' | 'SIN_LICENCIA' | 'PRUEBA_VENCIDA' | 'BAJA' | 'OTRA_PC' | 'SIN_HUELLA' | 'MEDICION';

export interface EstadoLicencia {
  modo: ModoLicencia;
  /** false = modo consulta: no se registran operaciones nuevas. */
  puedeOperar: boolean;
  edicion: 'MVP' | 'PREMIUM' | null;
  clase: 'NUEVA' | 'ADICIONAL' | null;
  /** Email de quien compró la licencia o pidió la prueba. */
  titular: string | null;
  venceEn: string | null;
  diasRestantes: number | null;
  ultimaRevision: string | null;
  motivoBaja: string | null;
  /** false en una compilación sin clave ni dirección del servidor de licencias. */
  servidorConfigurado: boolean;
}

/* ------------------------------------------------------------------ */
/* Actualizaciones                                                     */
/* ------------------------------------------------------------------ */

/**
 * SIN_SERVIDOR: compilación sin dirección o clave de actualizaciones. SIN_BUSCAR: todavía no se
 * consultó. El resto, en orden: AL_DIA, DISPONIBLE, DESCARGANDO, DESCARGADA, INSTALANDO.
 */
export type FaseActualizacion = 'SIN_SERVIDOR' | 'SIN_BUSCAR' | 'AL_DIA' | 'DISPONIBLE' | 'DESCARGANDO' | 'DESCARGADA' | 'INSTALANDO';

export interface EstadoActualizaciones {
  versionActual: string;
  fase: FaseActualizacion;
  disponible: { version: string; notas: string; tamanoBytes: number; publicada: string } | null;
  /** De 0 a 1 mientras descarga. */
  progreso: number | null;
  ultimaBusqueda: string | null;
  error: string | null;
  ultimoResultado: { tipo: 'ACTUALIZADA' | 'FALLIDA'; desde: string; hacia: string; en: string } | null;
}

/* ------------------------------------------------------------------ */
/* Medición (solo en la compilación de medición)                       */
/* ------------------------------------------------------------------ */

export interface MemoriaMedida {
  totalMb: number;
  principalMb: number;
  ventanaMb: number;
  gpuMb: number;
  otrosMb: number;
  /** Memoria libre de toda la PC. */
  libreSistemaMb: number;
}

export interface TiempoMedido {
  nombre: string;
  cantidad: number;
  promedioMs: number;
  p95Ms: number;
  maximoMs: number;
}

export interface EstadoMedicion {
  activa: boolean;
  venceEn: string | null;
  carpeta: string;
  arranqueMs: number | null;
  minutosAbierta: number;
  memoria: MemoriaMedida | null;
  baseMb: number;
  tiempos: TiempoMedido[];
  ultimaCarga: { cantidad: number; ms: number } | null;
  ultimaJornada: { ventas: number; ms: number; promedioMs: number; p95Ms: number; maximoMs: number } | null;
}
