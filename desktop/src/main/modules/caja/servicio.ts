/**
 * Caja: apertura, ingresos y egresos manuales, cierre con arqueo e historial.
 *
 * Solo efectivo físico. Una sesión puede quedar abierta varios días: el cierre es
 * opcional y el esperado siempre es monto inicial + movimientos de esa sesión.
 * Las ventas en efectivo (etapa 5) y las devoluciones (etapa 6) registran sus
 * movimientos con `registrarAutomatico`, dentro de su propia transacción.
 */
import type { EntradaValidada, PaginaMovimientosCaja, PaginaSesionesCaja, Rol } from '../../../shared/contratos';
import { formatearDinero } from '../../../shared/dinero';
import { ErrorDominio } from '../../../shared/errores';
import type { MovimientoRegistro, SesionCaja, TipoMovimientoCaja } from '../../../shared/modelos';
import type { RepositorioCaja } from './repositorio';

export class ServicioCaja {
  constructor(
    private readonly repositorio: RepositorioCaja,
    private readonly ahora: () => Date = () => new Date(),
  ) {}

  estado(): { sesion: SesionCaja | null } {
    return { sesion: this.repositorio.abierta() ?? null };
  }

  abrir(entrada: EntradaValidada<'caja:abrir'>, rol: Rol): SesionCaja {
    return this.repositorio.transaccion(() => {
      if (this.repositorio.abierta()) {
        throw new ErrorDominio('CAJA_YA_ABIERTA', 'La caja ya está abierta.');
      }
      const id = this.repositorio.abrir(entrada.montoInicialCentavos, entrada.nota, rol, this.ahora().toISOString());
      return this.repositorio.sesion(id)!;
    });
  }

  registrar(entrada: EntradaValidada<'caja:registrar'>, rol: Rol): SesionCaja {
    return this.repositorio.transaccion(() => {
      const sesion = this.exigirAbierta();
      const importe = entrada.tipo === 'INGRESO' ? entrada.importeCentavos : -entrada.importeCentavos;
      this.agregar(sesion, entrada.tipo, importe, entrada.descripcion, null, rol);
      return this.repositorio.sesion(sesion.id)!;
    });
  }

  /**
   * Para ventas y devoluciones: debe llamarse dentro de la transacción de la operación,
   * así la venta y su efectivo quedan juntos o no queda ninguno.
   */
  registrarAutomatico(tipo: TipoMovimientoCaja, importe: number, descripcion: string, referenciaId: number, rol: Rol): void {
    this.agregar(this.exigirAbierta(), tipo, importe, descripcion, referenciaId, rol);
  }

  cerrar(entrada: EntradaValidada<'caja:cerrar'>, rol: Rol): SesionCaja {
    return this.repositorio.transaccion(() => {
      const sesion = this.exigirAbierta();
      this.repositorio.cerrar(sesion.id, {
        contado: entrada.contadoCentavos,
        esperado: sesion.esperadoCentavos,
        totales: sesion.totales,
        nota: entrada.nota,
        rol,
        ahora: this.ahora().toISOString(),
      });
      return this.repositorio.sesion(sesion.id)!;
    });
  }

  /** El empleado ve la sesión abierta; las sesiones cerradas son historial del propietario. */
  movimientos(entrada: EntradaValidada<'caja:movimientos'>, rol: Rol): PaginaMovimientosCaja {
    const sesion = this.repositorio.sesion(entrada.sesionId);
    if (!sesion) throw new ErrorDominio('NO_ENCONTRADO', 'La sesión de caja no existe.');
    if (sesion.estado === 'CERRADA' && rol !== 'OWNER') {
      throw new ErrorDominio('NO_AUTORIZADO', 'El historial de cierres es solo para el propietario.');
    }
    const filas = this.repositorio.movimientos(sesion.id, entrada.antesDe ?? Number.MAX_SAFE_INTEGER, entrada.limite + 1);
    return { movimientos: filas.slice(0, entrada.limite), hayMas: filas.length > entrada.limite };
  }

  historial(entrada: EntradaValidada<'caja:historial'>): PaginaSesionesCaja {
    const filas = this.repositorio.cerradas(entrada.antesDe ?? Number.MAX_SAFE_INTEGER, entrada.limite + 1);
    return { sesiones: filas.slice(0, entrada.limite), hayMas: filas.length > entrada.limite };
  }

  /** Ingresos y egresos manuales de hoy (día local de la PC), para el Registro del día. */
  movimientosDelDia(): MovimientoRegistro[] {
    const ahora = this.ahora();
    const inicio = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate());
    const fin = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate() + 1);
    return this.repositorio
      .movimientosEntre(inicio.toISOString(), fin.toISOString())
      .filter((m) => m.tipo === 'INGRESO' || m.tipo === 'EGRESO')
      .map((m) => ({
        id: `caja-${m.id}`,
        tipo: m.tipo === 'INGRESO' ? 'INGRESO' : 'EGRESO',
        descripcion: m.descripcion ?? '',
        detalle: `${m.tipo === 'INGRESO' ? 'Ingreso' : 'Egreso'} manual · ${m.rol === 'OWNER' ? 'Propietario' : 'Empleado'}`,
        fecha: m.fecha,
        importeCentavos: Math.abs(m.importeCentavos),
      }));
  }

  private exigirAbierta(): SesionCaja {
    const sesion = this.repositorio.abierta();
    if (!sesion) throw new ErrorDominio('CAJA_CERRADA', 'La caja está cerrada. Abrila para registrar movimientos.');
    return sesion;
  }

  private agregar(
    sesion: SesionCaja,
    tipo: TipoMovimientoCaja,
    importe: number,
    descripcion: string | null,
    referenciaId: number | null,
    rol: Rol,
  ): void {
    if (importe < 0 && sesion.esperadoCentavos + importe < 0) {
      throw new ErrorDominio(
        'EFECTIVO_INSUFICIENTE',
        `En la caja debería haber ${formatearDinero(sesion.esperadoCentavos)}: no alcanza para sacar ${formatearDinero(-importe)}.`,
      );
    }
    this.repositorio.insertarMovimiento({
      sesionId: sesion.id,
      tipo,
      importe,
      descripcion,
      referenciaId,
      rol,
      ahora: this.ahora().toISOString(),
    });
  }
}
