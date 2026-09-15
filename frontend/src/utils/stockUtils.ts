import type { Producto } from "../types/producto";

export const estaPorVencer = (
  fechaVencimiento?: string
): boolean => {
  if (!fechaVencimiento) {
    return false;
  }

  const hoy = new Date();
  const vencimiento = new Date(fechaVencimiento);

  const diferencia =
    vencimiento.getTime() - hoy.getTime();

  const dias =
    diferencia / (1000 * 60 * 60 * 24);

  return dias >= 0 && dias <= 15;
};

export const necesitaReposicion = (
  producto: Producto
): boolean => {
  return (
    producto.stockActual <=
    producto.stockMinimo
  );
};

export const estaSinStock = (
  producto: Producto
): boolean => {
  return producto.stockActual === 0;
};

export const esStockBajo = (
  producto: Producto
): boolean => {
  return (
    producto.stockActual > 0 &&
    producto.stockActual <=
      producto.stockMinimo
  );
};