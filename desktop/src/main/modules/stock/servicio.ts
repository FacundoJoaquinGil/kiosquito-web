/**
 * Movimientos de stock: ingreso de mercadería, ajustes y correcciones.
 *
 * Cada operación es una transacción que lee el stock actual e inserta un movimiento
 * encadenado a él; la base rechaza cualquier movimiento que no parta del stock actual,
 * que deje stock negativo o que intente modificar uno existente. Así el stock de un
 * producto es siempre la suma de sus movimientos.
 */
import type { EntradaValidada, PaginaMovimientos, Rol } from '../../../shared/contratos';
import { esCantidadValida, formatearCantidad } from '../../../shared/dinero';
import { ErrorDominio } from '../../../shared/errores';
import { MOTIVOS_AJUSTE, type Producto } from '../../../shared/modelos';
import type { RepositorioProductos } from '../productos/repositorio';

/** Solo se corrigen movimientos manuales; las ventas se corrigen con cancelaciones y devoluciones. */
const CORREGIBLES = new Set(['INGRESO', 'AJUSTE_MANUAL']);

function conNota(base: string, nota: string | null): string {
  return nota ? `${base}: ${nota}` : base;
}

export class ServicioStock {
  constructor(
    private readonly repositorio: RepositorioProductos,
    private readonly ahora: () => Date = () => new Date(),
  ) {}

  movimientos(entrada: EntradaValidada<'stock:movimientos'>): PaginaMovimientos {
    this.exigirProducto(entrada.productoId);
    const filas = this.repositorio.movimientos(
      entrada.productoId,
      entrada.antesDe ?? Number.MAX_SAFE_INTEGER,
      entrada.limite + 1,
    );
    return { movimientos: filas.slice(0, entrada.limite), hayMas: filas.length > entrada.limite };
  }

  ingresar(entrada: EntradaValidada<'stock:ingresar'>, rol: Rol): Producto {
    return this.repositorio.transaccion(() => {
      const producto = this.exigirOperable(entrada.productoId);
      this.exigirCantidad(producto, entrada.cantidadMilesimas);
      return this.registrar(producto, 'INGRESO', entrada.cantidadMilesimas, entrada.nota, null, rol);
    });
  }

  ajustar(entrada: EntradaValidada<'stock:ajustar'>, rol: Rol): Producto {
    return this.repositorio.transaccion(() => {
      const producto = this.exigirOperable(entrada.productoId);
      let cantidad: number;
      let motivo: string;
      if (entrada.modo === 'CONTEO') {
        this.exigirCantidad(producto, entrada.stockRealMilesimas);
        cantidad = entrada.stockRealMilesimas - producto.stockMilesimas;
        if (cantidad === 0) {
          throw new ErrorDominio('SIN_CAMBIOS', 'El stock contado coincide con el registrado: no hace falta ajustar.');
        }
        motivo = conNota(MOTIVOS_AJUSTE.CONTEO, entrada.nota);
      } else {
        this.exigirCantidad(producto, Math.abs(entrada.cantidadMilesimas));
        cantidad = entrada.cantidadMilesimas;
        motivo = conNota(MOTIVOS_AJUSTE[entrada.motivo], entrada.nota);
      }
      return this.registrar(producto, 'AJUSTE_MANUAL', cantidad, motivo, null, rol);
    });
  }

  /**
   * Corrige un ingreso o ajuste cargado mal, sin tocarlo: agrega un movimiento por la
   * diferencia entre lo que debió ser y lo que vale hoy (con sus correcciones anteriores).
   */
  corregir(entrada: EntradaValidada<'stock:corregir'>, rol: Rol): Producto {
    return this.repositorio.transaccion(() => {
      const original = this.repositorio.movimiento(entrada.movimientoId);
      if (!original) throw new ErrorDominio('NO_ENCONTRADO', 'El movimiento no existe.');
      if (!CORREGIBLES.has(original.tipo) || original.cantidadEfectivaMilesimas === null) {
        throw new ErrorDominio(
          'NO_CORREGIBLE',
          'Solo se corrigen ingresos y ajustes. Las ventas se corrigen con una cancelación o devolución.',
        );
      }
      const producto = this.exigirOperable(original.productoId);
      const correcta = entrada.cantidadCorrectaMilesimas;
      if (original.tipo === 'INGRESO' && correcta < 0) {
        throw new ErrorDominio('CANTIDAD_INVALIDA', 'Un ingreso no puede quedar negativo. Usá 0 para anularlo.');
      }
      this.exigirCantidad(producto, Math.abs(correcta), true);
      const diferencia = correcta - original.cantidadEfectivaMilesimas;
      if (diferencia === 0) throw new ErrorDominio('SIN_CAMBIOS', 'El movimiento ya tiene esa cantidad.');
      return this.registrar(producto, 'CORRECCION', diferencia, entrada.motivo, original.id, rol);
    });
  }

  private registrar(
    producto: Producto,
    tipo: 'INGRESO' | 'AJUSTE_MANUAL' | 'CORRECCION',
    cantidad: number,
    motivo: string | null,
    referenciaId: number | null,
    rol: Rol,
  ): Producto {
    if (producto.stockMilesimas + cantidad < 0) {
      throw new ErrorDominio(
        'STOCK_INSUFICIENTE',
        `No alcanza el stock: hay ${formatearCantidad(producto.stockMilesimas, producto.unidadVenta)} y se quiere restar ${formatearCantidad(-cantidad, producto.unidadVenta)}.`,
      );
    }
    this.repositorio.insertarMovimiento({
      productoId: producto.id,
      tipo,
      cantidad,
      stockAnterior: producto.stockMilesimas,
      motivo,
      referenciaId,
      rol,
      ahora: this.ahora().toISOString(),
    });
    return this.exigirProducto(producto.id);
  }

  private exigirProducto(id: number): Producto {
    const producto = this.repositorio.producto(id);
    if (!producto) throw new ErrorDominio('NO_ENCONTRADO', 'El producto ya no existe.');
    return producto;
  }

  private exigirOperable(id: number): Producto {
    const producto = this.exigirProducto(id);
    if (producto.eliminado) {
      throw new ErrorDominio('PRODUCTO_ELIMINADO', 'El producto está dado de baja. Restauralo para mover su stock.');
    }
    return producto;
  }

  private exigirCantidad(producto: Producto, milesimas: number, admiteCero = false): void {
    if ((!admiteCero && milesimas === 0) || !esCantidadValida(milesimas, producto.unidadVenta)) {
      throw new ErrorDominio(
        'CANTIDAD_INVALIDA',
        producto.unidadVenta === 'UNIDAD'
          ? `«${producto.nombre}» se vende por unidad: la cantidad tiene que ser entera.`
          : 'La cantidad no es válida.',
      );
    }
  }
}
