/**
 * Cancelaciones y devoluciones. El propietario, de cualquier venta; el empleado, solo de ventas
 * de la caja abierta. Mismo patrón que la venta: una
 * transacción con clave de idempotencia.
 *
 *   1. Si la clave ya se usó, se devuelve el resultado original (doble clic, reintento).
 *   2. Relee la venta y lo ya devuelto de cada ítem; nunca se devuelve más de lo vendido.
 *   3. Calcula el importe a reintegrar acá (ver shared/devoluciones.ts).
 *   4. Registra la devolución y sus ítems; la base acumula la cantidad devuelta.
 *   5. Lo que vuelve al stock genera un movimiento CANCELACION o DEVOLUCION.
 *   6. En efectivo, el reintegro sale de la caja abierta. En tarjeta o transferencia el
 *      reintegro se hace fuera de la app: queda registrado si ya se entregó o si está pendiente.
 *   7. La venta pasa a CANCELADA, DEVOLUCION_PARCIAL o DEVOLUCION_COMPLETA.
 * Cualquier error revierte todo.
 */
import type { EntradaValidada, PaginaDevoluciones, ResultadoDevolucion, Rol } from '../../../shared/contratos';
import { cantidadDevolvible, importeADevolver } from '../../../shared/devoluciones';
import { esCantidadValida, formatearCantidad } from '../../../shared/dinero';
import { ErrorDominio } from '../../../shared/errores';
import type { ItemVenta, Venta } from '../../../shared/modelos';
import type { ServicioCaja } from '../caja/servicio';
import type { RepositorioProductos } from '../productos/repositorio';
import type { RepositorioVentas } from '../ventas/repositorio';
import type { ServicioVentas } from '../ventas/servicio';

interface Linea {
  item: ItemVenta;
  cantidad: number;
  importe: number;
  reponerStock: boolean;
}

export class ServicioDevoluciones {
  constructor(
    private readonly ventas: RepositorioVentas,
    private readonly servicioVentas: ServicioVentas,
    private readonly productos: RepositorioProductos,
    private readonly caja: ServicioCaja,
    private readonly ahora: () => Date = () => new Date(),
  ) {}

  registrar(entrada: EntradaValidada<'devoluciones:registrar'>, rol: Rol): ResultadoDevolucion {
    return this.ventas.transaccion(() => {
      const existente = this.ventas.devolucionPorClave(entrada.claveIdempotencia);
      if (existente !== undefined) {
        const devolucion = this.ventas.devolucion(existente)!;
        return { venta: this.exigirVenta(devolucion.ventaId), devolucion };
      }

      const venta = this.exigirVenta(entrada.ventaId);
      this.exigirPermiso(venta, rol);
      if (venta.estado === 'CANCELADA') {
        throw new ErrorDominio('VENTA_NO_CANCELABLE', `La venta #${venta.numero} ya está cancelada.`);
      }

      let lineas: Linea[];
      if (entrada.tipo === 'CANCELACION') {
        if (venta.devoluciones.length > 0) {
          throw new ErrorDominio(
            'VENTA_NO_CANCELABLE',
            `La venta #${venta.numero} ya tiene devoluciones: registrá una devolución por lo que queda.`,
          );
        }
        lineas = venta.items.map((item) => ({
          item,
          cantidad: item.cantidadMilesimas,
          importe: item.subtotalCentavos,
          reponerStock: true,
        }));
      } else {
        const porItem = new Map(venta.items.map((item) => [item.id, item]));
        const pedidos = new Map<number, { cantidad: number; reponerStock: boolean }>();
        for (const pedido of entrada.items) {
          const anterior = pedidos.get(pedido.itemVentaId);
          pedidos.set(pedido.itemVentaId, {
            cantidad: (anterior?.cantidad ?? 0) + pedido.cantidadMilesimas,
            reponerStock: pedido.reponerStock,
          });
        }
        lineas = [...pedidos].map(([itemVentaId, pedido]) => {
          const item = porItem.get(itemVentaId);
          if (!item) throw new ErrorDominio('NO_ENCONTRADO', 'Uno de los productos no pertenece a esta venta.');
          const disponible = cantidadDevolvible(item);
          if (pedido.cantidad > disponible) {
            throw new ErrorDominio(
              'DEVOLUCION_EXCEDIDA',
              disponible === 0
                ? `«${item.nombre}» ya se devolvió completo.`
                : `De «${item.nombre}» se pueden devolver como máximo ${formatearCantidad(disponible, item.unidad)}.`,
            );
          }
          if (!esCantidadValida(pedido.cantidad, item.unidad)) {
            throw new ErrorDominio('CANTIDAD_INVALIDA', `«${item.nombre}» se vendió por unidad: la cantidad tiene que ser entera.`);
          }
          return { item, cantidad: pedido.cantidad, importe: importeADevolver(item, pedido.cantidad), reponerStock: pedido.reponerStock };
        });
      }

      const importe = lineas.reduce((suma, linea) => suma + linea.importe, 0);
      if (importe <= 0) {
        throw new ErrorDominio('CANTIDAD_INVALIDA', 'La cantidad es demasiado chica: no hay importe para reintegrar.');
      }

      const efectivo = venta.metodoPago === 'EFECTIVO';
      const sesion = efectivo ? this.caja.exigirAbierta() : null;
      const ahora = this.ahora().toISOString();
      const devolucionId = this.ventas.insertarDevolucion({
        ventaId: venta.id,
        tipo: entrada.tipo,
        clave: entrada.claveIdempotencia,
        motivo: entrada.motivo,
        importe,
        metodoPago: venta.metodoPago,
        entregado: efectivo || entrada.reintegroEntregado,
        sesionCajaId: sesion?.id ?? null,
        rol,
        ahora,
      });

      for (const linea of lineas) {
        this.ventas.insertarItemDevuelto({
          devolucionId,
          itemVentaId: linea.item.id,
          cantidad: linea.cantidad,
          importe: linea.importe,
          reponeStock: linea.reponerStock,
        });
        if (linea.reponerStock) {
          const producto = this.productos.producto(linea.item.productoId)!;
          this.productos.insertarMovimiento({
            productoId: producto.id,
            tipo: entrada.tipo,
            cantidad: linea.cantidad,
            stockAnterior: producto.stockMilesimas,
            motivo: `${entrada.tipo === 'CANCELACION' ? 'Cancelación' : 'Devolución'} de la venta #${venta.numero}`,
            referenciaId: null,
            ventaId: venta.id,
            rol,
            ahora,
          });
        }
      }

      if (efectivo) {
        this.caja.registrarAutomatico(
          entrada.tipo === 'CANCELACION' ? 'CANCELACION_EFECTIVO' : 'DEVOLUCION_EFECTIVO',
          -importe,
          `${entrada.tipo === 'CANCELACION' ? 'Cancelación' : 'Devolución'} de la venta #${venta.numero}`,
          venta.id,
          rol,
        );
      }

      const actualizada = this.exigirVenta(venta.id);
      const todoDevuelto = actualizada.items.every((item) => cantidadDevolvible(item) === 0);
      this.ventas.cambiarEstado(
        venta.id,
        entrada.tipo === 'CANCELACION' ? 'CANCELADA' : todoDevuelto ? 'DEVOLUCION_COMPLETA' : 'DEVOLUCION_PARCIAL',
      );
      return { venta: this.exigirVenta(venta.id), devolucion: this.ventas.devolucion(devolucionId)! };
    });
  }

  /** Tarjeta o transferencia: el propietario confirma que ya le devolvió el dinero al cliente. */
  marcarEntregado(devolucionId: number, rol: Rol): Venta {
    return this.ventas.transaccion(() => {
      const devolucion = this.ventas.devolucion(devolucionId);
      if (!devolucion) throw new ErrorDominio('NO_ENCONTRADO', 'La devolución no existe.');
      this.exigirPermiso(this.exigirVenta(devolucion.ventaId), rol);
      if (devolucion.reintegroEntregado) throw new ErrorDominio('YA_ENTREGADO', 'Ese reintegro ya figura como entregado.');
      this.ventas.marcarEntregado(devolucionId, this.ahora().toISOString());
      return this.exigirVenta(devolucion.ventaId);
    });
  }

  listar(entrada: EntradaValidada<'devoluciones:listar'>): PaginaDevoluciones {
    const filas = this.ventas.devolucionesPagina(entrada.antesDe ?? Number.MAX_SAFE_INTEGER, entrada.rol ?? null, entrada.limite + 1);
    return { devoluciones: filas.slice(0, entrada.limite), hayMas: filas.length > entrada.limite };
  }

  /**
   * Matriz de permisos (modificada el 15/12/2026): el propietario devuelve cualquier venta; el
   * empleado, solo las de la caja abierta (errores del mostrador y reclamos del mismo turno).
   */
  private exigirPermiso(venta: Venta, rol: Rol): void {
    if (rol === 'OWNER') return;
    const abierta = this.caja.estado().sesion;
    if (!abierta || abierta.id !== venta.sesionCajaId) {
      throw new ErrorDominio(
        'NO_AUTORIZADO',
        `La venta #${venta.numero} es de una caja anterior: la cancelación o devolución la hace el propietario.`,
      );
    }
  }

  private exigirVenta(id: number): Venta {
    const venta = this.servicioVentas.detalle(id);
    if (!venta) throw new ErrorDominio('NO_ENCONTRADO', 'La venta no existe.');
    return venta;
  }
}
