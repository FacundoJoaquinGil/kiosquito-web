/**
 * SQL de la caja. Sin reglas de negocio: las garantías de integridad están en la
 * migración 0004 (una sola sesión abierta, movimientos solo en la abierta, historial
 * inmutable y esperado correcto al cerrar).
 */
import type { Base } from '../../db/conexion';
import type { Rol } from '../../../shared/contratos';
import type { MovimientoCaja, SesionCaja, TipoMovimientoCaja, TotalesCaja } from '../../../shared/modelos';

interface FilaSesion {
  id: number;
  estado: 'ABIERTA' | 'CERRADA';
  abierta_en: string;
  abierta_por: Rol;
  monto_inicial_centavos: number;
  nota_apertura: string | null;
  cerrada_en: string | null;
  cerrada_por: Rol | null;
  contado_centavos: number | null;
  esperado_centavos: number | null;
  diferencia_centavos: number | null;
  nota_cierre: string | null;
  resumen: string | null;
}

interface FilaMovimiento {
  id: number;
  sesion_id: number;
  tipo: TipoMovimientoCaja;
  importe_centavos: number;
  descripcion: string | null;
  referencia_id: number | null;
  rol: Rol;
  creado_en: string;
}

interface FilaTotales {
  ingresos: number;
  egresos: number;
  ventas: number;
  devoluciones: number;
  devoluciones_empleado: number;
  cantidad: number;
  suma: number;
}

export interface Cierre {
  contado: number;
  esperado: number;
  totales: TotalesCaja;
  nota: string | null;
  rol: Rol;
  ahora: string;
}

function aMovimiento(fila: FilaMovimiento): MovimientoCaja {
  return {
    id: fila.id,
    sesionId: fila.sesion_id,
    tipo: fila.tipo,
    importeCentavos: fila.importe_centavos,
    descripcion: fila.descripcion,
    referenciaId: fila.referencia_id,
    rol: fila.rol,
    fecha: fila.creado_en,
  };
}

export class RepositorioCaja {
  private readonly sql;

  constructor(private readonly db: Base) {
    this.sql = {
      abierta: db.prepare<[], FilaSesion>("SELECT * FROM sesiones_caja WHERE estado = 'ABIERTA'"),
      sesion: db.prepare<[number], FilaSesion>('SELECT * FROM sesiones_caja WHERE id = ?'),
      cerradas: db.prepare<[number, number], FilaSesion>(
        "SELECT * FROM sesiones_caja WHERE estado = 'CERRADA' AND id < ? ORDER BY id DESC LIMIT ?",
      ),
      abrir: db.prepare(
        `INSERT INTO sesiones_caja (estado, abierta_en, abierta_por, monto_inicial_centavos, nota_apertura)
         VALUES ('ABIERTA', @ahora, @rol, @montoInicial, @nota)`,
      ),
      cerrar: db.prepare(
        `UPDATE sesiones_caja SET estado = 'CERRADA', cerrada_en = @ahora, cerrada_por = @rol,
           contado_centavos = @contado, esperado_centavos = @esperado, diferencia_centavos = @contado - @esperado,
           nota_cierre = @nota, resumen = @resumen
         WHERE id = @id`,
      ),
      totales: db.prepare<[number], FilaTotales>(
        `SELECT
           coalesce(sum(CASE WHEN tipo = 'INGRESO' THEN importe_centavos END), 0) AS ingresos,
           coalesce(-sum(CASE WHEN tipo = 'EGRESO' THEN importe_centavos END), 0) AS egresos,
           coalesce(sum(CASE WHEN tipo = 'VENTA_EFECTIVO' THEN importe_centavos END), 0) AS ventas,
           coalesce(-sum(CASE WHEN tipo IN ('DEVOLUCION_EFECTIVO', 'CANCELACION_EFECTIVO') THEN importe_centavos END), 0) AS devoluciones,
           coalesce(-sum(CASE WHEN tipo IN ('DEVOLUCION_EFECTIVO', 'CANCELACION_EFECTIVO') AND rol = 'EMPLOYEE' THEN importe_centavos END), 0)
             AS devoluciones_empleado,
           count(*) AS cantidad,
           coalesce(sum(importe_centavos), 0) AS suma
         FROM movimientos_caja WHERE sesion_id = ?`,
      ),
      insertarMovimiento: db.prepare(
        `INSERT INTO movimientos_caja (sesion_id, tipo, importe_centavos, descripcion, referencia_id, rol, creado_en)
         VALUES (@sesionId, @tipo, @importe, @descripcion, @referenciaId, @rol, @ahora)`,
      ),
      movimientos: db.prepare<[number, number, number], FilaMovimiento>(
        'SELECT * FROM movimientos_caja WHERE sesion_id = ? AND id < ? ORDER BY id DESC LIMIT ?',
      ),
      movimientosEntre: db.prepare<[string, string], FilaMovimiento>(
        'SELECT * FROM movimientos_caja WHERE creado_en >= ? AND creado_en < ? ORDER BY id DESC',
      ),
    };
  }

  transaccion<T>(trabajo: () => T): T {
    return this.db.transaction(trabajo).immediate();
  }

  private aSesion(fila: FilaSesion): SesionCaja {
    const abierta = fila.estado === 'ABIERTA';
    let totales: TotalesCaja;
    let esperado: number;
    if (abierta || fila.resumen === null) {
      const t = this.sql.totales.get(fila.id)!;
      totales = {
        ingresosCentavos: t.ingresos,
        egresosCentavos: t.egresos,
        ventasEfectivoCentavos: t.ventas,
        devolucionesCentavos: t.devoluciones,
        devolucionesEmpleadoCentavos: t.devoluciones_empleado,
        cantidadMovimientos: t.cantidad,
      };
      esperado = fila.monto_inicial_centavos + t.suma;
    } else {
      // Cierres guardados antes de que existiera un total se leen con ese total en 0.
      totales = { devolucionesEmpleadoCentavos: 0, ...(JSON.parse(fila.resumen) as Partial<TotalesCaja>) } as TotalesCaja;
      esperado = fila.esperado_centavos ?? 0;
    }
    return {
      id: fila.id,
      estado: fila.estado,
      abiertaEn: fila.abierta_en,
      abiertaPor: fila.abierta_por,
      montoInicialCentavos: fila.monto_inicial_centavos,
      notaApertura: fila.nota_apertura,
      totales,
      esperadoCentavos: esperado,
      cerradaEn: fila.cerrada_en,
      cerradaPor: fila.cerrada_por,
      contadoCentavos: fila.contado_centavos,
      diferenciaCentavos: fila.diferencia_centavos,
      notaCierre: fila.nota_cierre,
    };
  }

  abierta(): SesionCaja | undefined {
    const fila = this.sql.abierta.get();
    return fila ? this.aSesion(fila) : undefined;
  }

  sesion(id: number): SesionCaja | undefined {
    const fila = this.sql.sesion.get(id);
    return fila ? this.aSesion(fila) : undefined;
  }

  cerradas(antesDe: number, limite: number): SesionCaja[] {
    return this.sql.cerradas.all(antesDe, limite).map((fila) => this.aSesion(fila));
  }

  abrir(montoInicial: number, nota: string | null, rol: Rol, ahora: string): number {
    return Number(this.sql.abrir.run({ montoInicial, nota, rol, ahora }).lastInsertRowid);
  }

  cerrar(id: number, cierre: Cierre): void {
    this.sql.cerrar.run({
      id,
      contado: cierre.contado,
      esperado: cierre.esperado,
      nota: cierre.nota,
      rol: cierre.rol,
      ahora: cierre.ahora,
      resumen: JSON.stringify(cierre.totales),
    });
  }

  insertarMovimiento(movimiento: {
    sesionId: number;
    tipo: TipoMovimientoCaja;
    importe: number;
    descripcion: string | null;
    referenciaId: number | null;
    rol: Rol;
    ahora: string;
  }): number {
    return Number(this.sql.insertarMovimiento.run(movimiento).lastInsertRowid);
  }

  movimientos(sesionId: number, antesDe: number, limite: number): MovimientoCaja[] {
    return this.sql.movimientos.all(sesionId, antesDe, limite).map(aMovimiento);
  }

  movimientosEntre(desde: string, hasta: string): MovimientoCaja[] {
    return this.sql.movimientosEntre.all(desde, hasta).map(aMovimiento);
  }
}
