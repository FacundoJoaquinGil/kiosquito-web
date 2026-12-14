/**
 * DATOS DE DEMOSTRACIÓN. Solo se incluyen al compilar con `npm run build:demo`
 * (VITE_DATOS_DEMO=1). La compilación normal y los instaladores no los contienen:
 * fuentes.ts los carga con un import dinámico dentro de una condición que Vite
 * resuelve como falsa al compilar, y esa rama se elimina.
 *
 * Sirven para revisar cómo se ve y se comporta cada pantalla con un comercio típico.
 */
import type { MetodoPago, MovimientoRegistro, ResumenVenta } from '../../shared/modelos';

type Fila = [codigo: string, nombre: string, categoria: string, precioPesos: number, stock: number, minimo: number | null, kg?: boolean];

const FILAS: Fila[] = [
  ['7790895000997', 'Coca-Cola 500 ml', 'Bebidas', 1800, 24, 10],
  ['7790895001239', 'Coca-Cola 2,25 l', 'Bebidas', 4200, 6, 6],
  ['7790895000102', 'Sprite 500 ml', 'Bebidas', 1700, 4, 10],
  ['7790895000201', 'Fanta naranja 500 ml', 'Bebidas', 1700, 15, 8],
  ['7798062540018', 'Agua mineral 500 ml', 'Bebidas', 1100, 36, 12],
  ['7790950000304', 'Agua saborizada pomelo 1,5 l', 'Bebidas', 2300, 0, 4],
  ['7792799000417', 'Cerveza lata 473 ml', 'Bebidas', 2600, 30, 12],
  ['7790387000519', 'Jugo en polvo naranja', 'Bebidas', 650, 50, 20],
  ['7790040123456', 'Alfajor triple chocolate', 'Golosinas', 1500, 42, 15],
  ['7790040123463', 'Alfajor simple dulce de leche', 'Golosinas', 900, 3, 12],
  ['7790580100018', 'Chicles menta x10', 'Golosinas', 700, 60, 20],
  ['7790580100025', 'Caramelos frutales x100 g', 'Golosinas', 1200, 18, 10],
  ['7791249000123', 'Chocolate con leche 100 g', 'Golosinas', 3200, 9, 6],
  ['7791249000130', 'Turrón de maní', 'Golosinas', 500, 0, 10],
  ['7790310000155', 'Papas fritas clásicas 145 g', 'Snacks', 2900, 14, 6],
  ['7790310000162', 'Palitos salados 100 g', 'Snacks', 1600, 11, 6],
  ['7790310000179', 'Maní salado 120 g', 'Snacks', 1400, 2, 6],
  ['7790170000180', 'Galletitas de agua 3 x 100 g', 'Almacén', 1900, 20, 8],
  ['7790170000197', 'Galletitas dulces vainilla', 'Almacén', 1500, 16, 8],
  ['7790060000204', 'Yerba mate 500 g', 'Almacén', 3800, 12, 6],
  ['7790060000211', 'Azúcar 1 kg', 'Almacén', 1600, 7, 5],
  ['7790060000228', 'Fideos tirabuzón 500 g', 'Almacén', 1300, 22, 8],
  ['7790060000235', 'Arroz largo fino 1 kg', 'Almacén', 2100, 9, 5],
  ['7790060000242', 'Aceite girasol 900 ml', 'Almacén', 3400, 5, 5],
  ['7791620000259', 'Leche entera 1 l', 'Lácteos', 1650, 18, 12],
  ['7791620000266', 'Yogur bebible frutilla 1 l', 'Lácteos', 2800, 6, 4],
  ['7791620000273', 'Manteca 200 g', 'Lácteos', 3100, 1, 4],
  ['7798000000280', 'Pan lactal blanco', 'Panificados', 2900, 8, 4],
  ['7798000000297', 'Medialunas x6', 'Panificados', 3600, 4, 3],
  ['QUESO-01', 'Queso cremoso', 'Fiambres', 12500, 4.75, 1, true],
  ['JAMON-01', 'Jamón cocido', 'Fiambres', 16800, 2.3, 1, true],
  ['SALAME-01', 'Salame milán', 'Fiambres', 19500, 0.4, 0.5, true],
  ['7790100000301', 'Cigarrillos box 20', 'Cigarrillos', 4300, 40, 20],
  ['7790100000318', 'Cigarrillos común 20', 'Cigarrillos', 3900, 12, 20],
  ['7790100000325', 'Encendedor', 'Cigarrillos', 1200, 25, 10],
  ['7791290000332', 'Lavandina 1 l', 'Limpieza', 1300, 10, 4],
  ['7791290000349', 'Detergente 500 ml', 'Limpieza', 1900, 6, 4],
  ['7791290000356', 'Papel higiénico x4', 'Limpieza', 2700, 0, 4],
  ['7790990000363', 'Pilas AA x2', 'Varios', 2400, 14, 4],
  ['7790990000370', 'Tarjeta SUBE (carga)', 'Varios', 0, 0, null],
];

/**
 * Carga los productos de demostración en la base, a través de los mismos servicios que usa
 * la pantalla de Stock (categorías, alta con stock inicial). Solo el propietario puede
 * hacerlo: si la sesión es de empleado, no carga nada.
 */
export async function sembrarProductosDemo(): Promise<boolean> {
  const categorias = new Map<string, number>();
  for (const nombre of new Set(FILAS.map((fila) => fila[2]))) {
    const resultado = await window.kiosquito.categorias.crear({ nombre });
    if (!resultado.ok) return false;
    categorias.set(nombre, resultado.datos.id);
  }
  for (const [codigo, nombre, categoria, precio, stock, minimo, kg] of FILAS) {
    if (precio <= 0) continue;
    await window.kiosquito.productos.crear({
      codigo,
      nombre,
      descripcion: null,
      categoriaId: categorias.get(categoria) ?? null,
      unidadVenta: kg ? 'KG' : 'UNIDAD',
      precioCentavos: precio * 100,
      stockInicialMilesimas: Math.round(stock * 1000),
      stockMinimoMilesimas: minimo === null ? null : Math.round(minimo * 1000),
    });
  }
  return true;
}

function haceMinutos(minutos: number): string {
  return new Date(Date.now() - minutos * 60_000).toISOString();
}

const VENTAS: Array<[minutos: number, detalle: string, pesos: number, metodo: MetodoPago]> = [
  [4, 'Coca-Cola 500 ml x2, Alfajor triple chocolate', 5100, 'EFECTIVO'],
  [11, 'Cigarrillos box 20, Encendedor', 5500, 'TARJETA'],
  [19, 'Queso cremoso 0,25 kg, Pan lactal blanco', 6025, 'TRANSFERENCIA'],
  [27, 'Agua mineral 500 ml', 1100, 'EFECTIVO'],
  [42, 'Yerba mate 500 g, Azúcar 1 kg', 5400, 'EFECTIVO'],
  [58, 'Papas fritas clásicas 145 g, Cerveza lata 473 ml x2', 8100, 'TRANSFERENCIA'],
  [75, 'Chicles menta x10 x3', 2100, 'EFECTIVO'],
  [96, 'Leche entera 1 l x2, Medialunas x6', 6900, 'TARJETA'],
];

export const VENTAS_DEMO: ResumenVenta[] = VENTAS.map(([minutos, detalle, pesos, metodo], indice) => ({
  id: `venta-demo-${indice}`,
  numero: 1048 - indice,
  fecha: haceMinutos(minutos),
  detalle,
  totalCentavos: pesos * 100,
  metodoPago: metodo,
}));

/** Ventas simuladas para el Registro (las ventas reales llegan en la etapa 5). */
export const VENTAS_REGISTRO_DEMO: MovimientoRegistro[] = VENTAS_DEMO.map((venta) => ({
  id: `mov-${venta.id}`,
  tipo: 'VENTA' as const,
  descripcion: venta.detalle,
  detalle: `Venta #${venta.numero}`,
  fecha: venta.fecha,
  importeCentavos: venta.totalCentavos,
}));

/**
 * Abre la caja y registra ingresos y egresos de ejemplo a través de los servicios reales.
 * Solo si nunca hubo una caja abierta hoy y no hay una abierta ahora.
 */
export async function sembrarCajaDemo(): Promise<boolean> {
  const estado = await window.kiosquito.caja.estado();
  if (!estado.ok || estado.datos.sesion !== null) return false;
  const apertura = await window.kiosquito.caja.abrir({ montoInicialCentavos: 5000000, nota: 'Cambio del día' });
  if (!apertura.ok) return false;
  await window.kiosquito.caja.registrar({ tipo: 'INGRESO', importeCentavos: 2000000, descripcion: 'Cambio para la caja' });
  await window.kiosquito.caja.registrar({ tipo: 'EGRESO', importeCentavos: 4500000, descripcion: 'Pago al repartidor de bebidas' });
  await window.kiosquito.caja.registrar({ tipo: 'EGRESO', importeCentavos: 350000, descripcion: 'Compra de bolsas' });
  return true;
}

export const RESUMEN_DEMO = {
  totalVendidoCentavos: VENTAS_DEMO.reduce((total, venta) => total + venta.totalCentavos, 0),
  cantidadVentas: VENTAS_DEMO.length,
};
