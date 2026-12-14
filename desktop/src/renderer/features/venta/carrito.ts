/**
 * Lógica del carrito, pura y sin React (se prueba sola).
 *
 * El carrito nunca supera el stock que conoce la interfaz. Igual, la validación que
 * cuenta es la del servicio de ventas al confirmar (etapa 5), dentro de la transacción.
 */
import { MILESIMAS_POR_UNIDAD, calcularImporte } from '../../../shared/dinero';
import type { Producto } from '../../../shared/modelos';

export interface LineaCarrito {
  producto: Producto;
  cantidadMilesimas: number;
}

export type AccionCarrito =
  | { tipo: 'agregar'; producto: Producto; cantidadMilesimas?: number }
  | { tipo: 'aumentar'; id: number }
  | { tipo: 'disminuir'; id: number }
  | { tipo: 'quitar'; id: number }
  | { tipo: 'vaciar' };

/** Cuánto suma un "+" o un escaneo: una unidad (los productos por kilo piden el peso aparte). */
const PASO = MILESIMAS_POR_UNIDAD;

function cabeEnStock(producto: Producto, cantidadMilesimas: number): boolean {
  return cantidadMilesimas <= producto.stockMilesimas;
}

export function reducirCarrito(lineas: LineaCarrito[], accion: AccionCarrito): LineaCarrito[] {
  switch (accion.tipo) {
    case 'agregar': {
      const cantidad = accion.cantidadMilesimas ?? PASO;
      if (cantidad <= 0) return lineas;
      const existente = lineas.find((linea) => linea.producto.id === accion.producto.id);
      if (!existente) {
        return cabeEnStock(accion.producto, cantidad) ? [...lineas, { producto: accion.producto, cantidadMilesimas: cantidad }] : lineas;
      }
      const nueva = existente.cantidadMilesimas + cantidad;
      if (!cabeEnStock(existente.producto, nueva)) return lineas;
      return lineas.map((linea) => (linea === existente ? { ...linea, cantidadMilesimas: nueva } : linea));
    }
    case 'aumentar':
      return lineas.map((linea) =>
        linea.producto.id === accion.id && cabeEnStock(linea.producto, linea.cantidadMilesimas + PASO)
          ? { ...linea, cantidadMilesimas: linea.cantidadMilesimas + PASO }
          : linea,
      );
    case 'disminuir':
      return lineas
        .map((linea) =>
          linea.producto.id === accion.id ? { ...linea, cantidadMilesimas: linea.cantidadMilesimas - PASO } : linea,
        )
        .filter((linea) => linea.cantidadMilesimas > 0);
    case 'quitar':
      return lineas.filter((linea) => linea.producto.id !== accion.id);
    case 'vaciar':
      return [];

  }
}

export function importeLinea(linea: LineaCarrito): number {
  return calcularImporte(linea.producto.precioCentavos, linea.cantidadMilesimas);
}

export function totalCarrito(lineas: readonly LineaCarrito[]): number {
  return lineas.reduce((total, linea) => total + importeLinea(linea), 0);
}

/** Artículos para el contador: unidades sumadas; cada producto por kilo cuenta como uno. */
export function cantidadArticulos(lineas: readonly LineaCarrito[]): number {
  return lineas.reduce(
    (total, linea) => total + (linea.producto.unidadVenta === 'KG' ? 1 : linea.cantidadMilesimas / MILESIMAS_POR_UNIDAD),
    0,
  );
}

export function puedeAumentar(linea: LineaCarrito): boolean {
  return cabeEnStock(linea.producto, linea.cantidadMilesimas + PASO);
}

/** Cuánto más se puede agregar de un producto sin superar su stock, contando lo que ya está en el carrito. */
export function disponibleParaAgregar(lineas: readonly LineaCarrito[], producto: Producto): number {
  const enCarrito = lineas.find((linea) => linea.producto.id === producto.id)?.cantidadMilesimas ?? 0;
  return producto.stockMilesimas - enCarrito;
}

/**
 * Las líneas con el producto en su versión actual (precio y stock al día). Un producto que
 * se dio de baja o se pausó mientras estaba en el carrito sale del carrito.
 */
export function actualizarLineas(lineas: readonly LineaCarrito[], productos: ReadonlyMap<number, Producto>): LineaCarrito[] {
  return lineas.flatMap((linea) => {
    const actual = productos.get(linea.producto.id);
    if (!actual || actual.eliminado || !actual.activo) return [];
    return [actual === linea.producto ? linea : { ...linea, producto: actual }];
  });
}
