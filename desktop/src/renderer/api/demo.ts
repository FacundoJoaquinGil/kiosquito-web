/**
 * DATOS DE DEMOSTRACIÓN. Solo se incluyen al compilar con `npm run build:demo`
 * (VITE_DATOS_DEMO=1). La compilación normal y los instaladores no los contienen:
 * fuentes.ts los carga con un import dinámico dentro de una condición que Vite
 * resuelve como falsa al compilar, y esa rama se elimina.
 *
 * Sirven para revisar cómo se ve y se comporta cada pantalla con un comercio típico.
 */
import { calcularImporte } from '../../shared/dinero';
import type { MetodoPago } from '../../shared/modelos';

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

/** Ventas de ejemplo: [productos por código y cantidad en milésimas], medio de pago. */
const VENTAS: Array<[items: Array<[codigo: string, milesimas: number]>, metodo: MetodoPago]> = [
  [[['7790895000997', 2000], ['7790040123456', 1000]], 'EFECTIVO'],
  [[['7790100000301', 1000], ['7790100000325', 1000]], 'TARJETA'],
  [[['QUESO-01', 250], ['7798000000280', 1000]], 'TRANSFERENCIA'],
  [[['7798062540018', 1000]], 'EFECTIVO'],
  [[['7790060000204', 1000], ['7790060000211', 1000]], 'EFECTIVO'],
  [[['7790310000155', 1000], ['7792799000417', 2000]], 'TRANSFERENCIA'],
  [[['7790580100018', 3000]], 'EFECTIVO'],
  [[['7791620000259', 2000], ['7798000000297', 1000]], 'TARJETA'],
];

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


async function sembrarVentasDemo(): Promise<void> {
  const productos = await window.kiosquito.productos.listar();
  if (!productos.ok) return;
  const porCodigo = new Map(productos.datos.map((p) => [p.codigo, p]));
  for (const [indice, [items, metodo]] of VENTAS.entries()) {
    const lineas = items.flatMap(([codigo, milesimas]) => {
      const producto = porCodigo.get(codigo);
      return producto ? [{ producto, milesimas }] : [];
    });
    const total = lineas.reduce((suma, l) => suma + calcularImporte(l.producto.precioCentavos, l.milesimas), 0);
    if (lineas.length === 0) continue;
    // Clave fija: si ya se cargó, el servicio devuelve la misma venta sin repetirla.
    await window.kiosquito.ventas.registrar({
      claveIdempotencia: `demo-venta-${indice + 1}`,
      items: lineas.map((l) => ({ productoId: l.producto.id, cantidadMilesimas: l.milesimas })),
      metodoPago: metodo,
      pagaConCentavos: null,
      totalEsperadoCentavos: total,
    });
  }
}

let preparacion: Promise<void> | null = null;

/**
 * Carga, una sola vez por apertura, los datos de ejemplo que falten: productos, caja abierta
 * con ingresos y egresos, y ventas. Todo pasa por los servicios reales; si la sesión es de
 * empleado, lo que solo puede hacer el propietario simplemente no se carga.
 */
export function prepararDemo(): Promise<void> {
  preparacion ??= (async () => {
    const productos = await window.kiosquito.productos.listar();
    if (productos.ok && productos.datos.length === 0) await sembrarProductosDemo();
    const registro = await window.kiosquito.registro.delDia();
    if (registro.ok && registro.datos.length === 0) {
      await sembrarCajaDemo();
      await sembrarVentasDemo();
    }
  })();
  return preparacion;
}
