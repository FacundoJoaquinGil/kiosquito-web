/**
 * Ventas: una transacción por venta.
 *
 *   1. Si ya existe una venta con esa clave de idempotencia, se devuelve (doble clic, reintento).
 *   2. Exige caja abierta (decisión 6).
 *   3. Relee producto, precio y stock dentro de la transacción; calcula subtotales y total
 *      en centavos acá, nunca con lo que mande la pantalla (solo se compara con lo que vio el cliente).
 *   4. Inserta la venta y sus ítems con los datos del producto congelados.
 *   5. Por cada ítem, un movimiento de stock VENTA encadenado al stock actual.
 *   6. Si es en efectivo, el movimiento de caja en la sesión abierta.
 * Cualquier error en cualquier paso revierte todo: no queda venta a medias.
 */
import type { EntradaValidada, PaginaVentas, Rol } from '../../../shared/contratos';
import { calcularImporte, esCantidadValida, formatearCantidad, formatearDinero } from '../../../shared/dinero';
import { ErrorDominio } from '../../../shared/errores';
import {
  METODOS_PAGO,
  NOMBRE_METODO_PAGO,
  type MovimientoRegistro,
  type ResumenDelDia,
  type ResumenVenta,
  type Venta,
} from '../../../shared/modelos';
import type { ServicioCaja } from '../caja/servicio';
import { rangoDelDia } from '../dia';
import type { RepositorioProductos } from '../productos/repositorio';
import type { FilaVenta, RepositorioVentas } from './repositorio';

/** Pasos donde las pruebas pueden simular un corte a mitad de la transacción. */
export type PasoVenta = 'venta' | 'items' | 'stock' | 'caja';

export interface OpcionesVentas {
  ahora?: () => Date;
  /** Solo pruebas: se llama al terminar cada paso dentro de la transacción. */
  alTerminarPaso?: (paso: PasoVenta) => void;
}

export class ServicioVentas {
  private readonly ahora: () => Date;
  private readonly alTerminarPaso: (paso: PasoVenta) => void;

  constructor(
    private readonly ventas: RepositorioVentas,
    private readonly productos: RepositorioProductos,
    private readonly caja: ServicioCaja,
    opciones: OpcionesVentas = {},
  ) {
    this.ahora = opciones.ahora ?? (() => new Date());
    this.alTerminarPaso = opciones.alTerminarPaso ?? (() => undefined);
  }

  registrar(entrada: EntradaValidada<'ventas:registrar'>, rol: Rol): Venta {
    return this.ventas.transaccion(() => {
      const existente = this.ventas.porClave(entrada.claveIdempotencia);
      if (existente !== undefined) return this.armarVenta(this.ventas.venta(existente)!);

      const sesion = this.caja.exigirAbierta();

      // Un producto repetido en la lista se suma en una sola línea.
      const cantidades = new Map<number, number>();
      for (const item of entrada.items) {
        cantidades.set(item.productoId, (cantidades.get(item.productoId) ?? 0) + item.cantidadMilesimas);
      }

      const lineas = [...cantidades].map(([productoId, cantidad]) => {
        const producto = this.productos.producto(productoId);
        if (!producto || producto.eliminado || !producto.activo) {
          throw new ErrorDominio(
            'PRODUCTO_NO_DISPONIBLE',
            producto ? `«${producto.nombre}» ya no está disponible para la venta.` : 'Un producto del carrito ya no existe.',
          );
        }
        if (!esCantidadValida(cantidad, producto.unidadVenta)) {
          throw new ErrorDominio('CANTIDAD_INVALIDA', `«${producto.nombre}» se vende por unidad: la cantidad tiene que ser entera.`);
        }
        if (cantidad > producto.stockMilesimas) {
          throw new ErrorDominio(
            'STOCK_INSUFICIENTE',
            `No alcanza el stock de «${producto.nombre}»: hay ${formatearCantidad(producto.stockMilesimas, producto.unidadVenta)} y se quieren vender ${formatearCantidad(cantidad, producto.unidadVenta)}.`,
          );
        }
        const subtotal = calcularImporte(producto.precioCentavos, cantidad);
        if (subtotal <= 0) {
          throw new ErrorDominio('CANTIDAD_INVALIDA', `La cantidad de «${producto.nombre}» es demasiado chica para cobrarla.`);
        }
        return { producto, cantidad, subtotal };
      });

      const total = lineas.reduce((suma, linea) => suma + linea.subtotal, 0);
      if (total !== entrada.totalEsperadoCentavos) {
        throw new ErrorDominio(
          'PRECIO_CAMBIADO',
          `Cambió algún precio: el total correcto es ${formatearDinero(total)}. Revisá el carrito y volvé a cobrar.`,
        );
      }

      const efectivo = entrada.metodoPago === 'EFECTIVO';
      const pagaCon = efectivo ? entrada.pagaConCentavos : null;
      if (pagaCon !== null && pagaCon < total) {
        throw new ErrorDominio('PAGO_INSUFICIENTE', `Con ${formatearDinero(pagaCon)} no alcanza para pagar ${formatearDinero(total)}.`);
      }

      const ahora = this.ahora().toISOString();
      const numero = this.ventas.siguienteNumero();
      const ventaId = this.ventas.insertar({
        numero,
        clave: entrada.claveIdempotencia,
        metodoPago: entrada.metodoPago,
        total,
        pagaCon,
        sesionCajaId: sesion.id,
        rol,
        ahora,
      });
      this.alTerminarPaso('venta');

      for (const { producto, cantidad, subtotal } of lineas) {
        this.ventas.insertarItem({
          ventaId,
          productoId: producto.id,
          codigo: producto.codigo,
          nombre: producto.nombre,
          unidad: producto.unidadVenta,
          precio: producto.precioCentavos,
          cantidad,
          subtotal,
        });
      }
      this.alTerminarPaso('items');

      for (const { producto, cantidad } of lineas) {
        this.productos.insertarMovimiento({
          productoId: producto.id,
          tipo: 'VENTA',
          cantidad: -cantidad,
          stockAnterior: producto.stockMilesimas,
          motivo: `Venta #${numero}`,
          referenciaId: null,
          ventaId,
          rol,
          ahora,
        });
      }
      this.alTerminarPaso('stock');

      if (efectivo) this.caja.registrarAutomatico('VENTA_EFECTIVO', total, `Venta #${numero}`, ventaId, rol);
      this.alTerminarPaso('caja');

      return this.armarVenta(this.ventas.venta(ventaId)!);
    });
  }

  /** El propietario ve todas las ventas; el empleado, las de hoy. */
  listar(entrada: EntradaValidada<'ventas:listar'>, rol: Rol): PaginaVentas {
    const hoy = rangoDelDia(this.ahora()).desde;
    let desde = entrada.desde ?? '';
    if (rol === 'EMPLOYEE' && desde < hoy) desde = hoy;
    const filas = this.ventas.pagina(entrada.antesDe ?? Number.MAX_SAFE_INTEGER, desde, entrada.limite + 1);
    return { ventas: filas.slice(0, entrada.limite).map((fila) => this.resumir(fila)), hayMas: filas.length > entrada.limite };
  }

  obtener(id: number, rol: Rol): Venta {
    const fila = this.ventas.venta(id);
    if (!fila) throw new ErrorDominio('NO_ENCONTRADO', 'La venta no existe.');
    if (rol === 'EMPLOYEE' && fila.creado_en < rangoDelDia(this.ahora()).desde) {
      throw new ErrorDominio('NO_AUTORIZADO', 'Las ventas de días anteriores son solo para el propietario.');
    }
    return this.armarVenta(fila);
  }

  /**
   * Lo vendido hoy, neto: ventas del día menos cancelaciones y devoluciones registradas hoy
   * (aunque la venta sea de otro día). Así ningún día cambia después de cerrado.
   */
  resumenDelDia(): ResumenDelDia {
    const { desde, hasta } = rangoDelDia(this.ahora());
    const porMetodo = Object.fromEntries(METODOS_PAGO.map((m) => [m, 0])) as ResumenDelDia['porMetodo'];
    let cantidadVentas = 0;
    for (const fila of this.ventas.totalesEntre(desde, hasta)) {
      porMetodo[fila.metodo_pago] += fila.total;
      cantidadVentas += fila.cantidad;
    }
    for (const fila of this.ventas.devolucionesTotalesEntre(desde, hasta)) porMetodo[fila.metodo_pago] -= fila.total;
    const totalVendidoCentavos = METODOS_PAGO.reduce((suma, m) => suma + porMetodo[m], 0);
    return { totalVendidoCentavos, cantidadVentas, porMetodo };
  }

  /** Ventas e ingresos/egresos de caja de hoy, del más nuevo al más viejo. */
  registroDelDia(): MovimientoRegistro[] {
    const { desde, hasta } = rangoDelDia(this.ahora());
    const ventas: MovimientoRegistro[] = this.ventas.entre(desde, hasta).map((fila) => {
      const resumen = this.resumir(fila);
      return {
        id: `venta-${fila.id}`,
        tipo: 'VENTA',
        descripcion: resumen.detalle,
        detalle: `Venta #${fila.numero} · ${NOMBRE_METODO_PAGO[fila.metodo_pago]}`,
        fecha: fila.creado_en,
        importeCentavos: fila.total_centavos,
      };
    });
    const devoluciones: MovimientoRegistro[] = this.ventas.devolucionesEntre(desde, hasta).map((d) => ({
      id: `devolucion-${d.id}-venta-${d.ventaId}`,
      tipo: 'DEVOLUCION',
      descripcion:
        d.tipo === 'CANCELACION'
          ? `Cancelación de la venta #${d.numeroVenta}`
          : `Devolución de la venta #${d.numeroVenta}: ${d.items.map((i) => i.nombre).join(', ')}`,
      detalle: `${d.motivo} · ${NOMBRE_METODO_PAGO[d.metodoPago]}${d.reintegroEntregado ? '' : ' · reintegro pendiente'}`,
      fecha: d.fecha,
      importeCentavos: d.importeCentavos,
    }));
    return [...ventas, ...devoluciones, ...this.caja.movimientosDelDia()].sort((a, b) => b.fecha.localeCompare(a.fecha));
  }

  private resumir(fila: FilaVenta): ResumenVenta {
    const items = this.ventas.items(fila.id);
    const detalle = items
      .map((item) =>
        item.unidad === 'KG'
          ? `${item.nombre} ${formatearCantidad(item.cantidadMilesimas, 'KG')}`
          : item.cantidadMilesimas > 1000
            ? `${item.nombre} x${item.cantidadMilesimas / 1000}`
            : item.nombre,
      )
      .join(', ');
    return {
      id: fila.id,
      numero: fila.numero,
      fecha: fila.creado_en,
      detalle,
      totalCentavos: fila.total_centavos,
      metodoPago: fila.metodo_pago,
      estado: fila.estado,
      rol: fila.rol,
    };
  }

  /** La venta completa, sin control de rol (para otros servicios del proceso principal). */
  detalle(id: number): Venta | undefined {
    const fila = this.ventas.venta(id);
    return fila ? this.armarVenta(fila) : undefined;
  }

  private armarVenta(fila: FilaVenta): Venta {
    const devoluciones = this.ventas.devolucionesDeVenta(fila.id);
    return {
      ...this.resumir(fila),
      items: this.ventas.items(fila.id),
      devoluciones,
      totalNetoCentavos: fila.total_centavos - devoluciones.reduce((suma, d) => suma + d.importeCentavos, 0),
      pagaConCentavos: fila.paga_con_centavos,
      vueltoCentavos: fila.paga_con_centavos === null ? null : fila.paga_con_centavos - fila.total_centavos,
      sesionCajaId: fila.sesion_caja_id,
    };
  }
}
