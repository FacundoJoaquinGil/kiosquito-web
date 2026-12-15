import { describe, expect, it } from 'vitest';

import type { Producto } from '../src/shared/modelos';
import { cantidadArticulos, puedeAumentar, reducirCarrito, totalCarrito, type LineaCarrito } from '../src/renderer/features/venta/carrito';
import { esStockBajo, estaSinStock, obtenerEstadoStock, productosAReponer } from '../src/renderer/features/productos/estadoStock';
import { obtenerPaginasVisibles, paginaValida, paginar, totalDePaginas } from '../src/renderer/ui/calculoPaginas';
import { coincide, horaCorta, normalizar } from '../src/renderer/ui/texto';

function producto(parcial: Partial<Producto> & Pick<Producto, 'id'>): Producto {
  return {
    codigo: String(parcial.id),
    nombre: `Producto ${parcial.id}`,
    descripcion: null,
    categoriaId: null,
    categoria: null,
    unidadVenta: 'UNIDAD',
    precioCentavos: 100000,
    stockMilesimas: 10000,
    stockMinimoMilesimas: null,
    activo: true,
    eliminado: false,
    ...parcial,
  };
}

describe('carrito', () => {
  const alfajor = producto({ id: 1, precioCentavos: 120000, stockMilesimas: 3000 });
  const queso = producto({ id: 2, unidadVenta: 'KG', precioCentavos: 1250000, stockMilesimas: 5000 });

  it('agrega, suma y calcula el total en centavos', () => {
    let carrito: LineaCarrito[] = [];
    carrito = reducirCarrito(carrito, { tipo: 'agregar', producto: alfajor });
    carrito = reducirCarrito(carrito, { tipo: 'agregar', producto: alfajor });
    carrito = reducirCarrito(carrito, { tipo: 'agregar', producto: queso, cantidadMilesimas: 250 });
    expect(carrito).toHaveLength(2);
    expect(totalCarrito(carrito)).toBe(2 * 120000 + 312500);
    expect(cantidadArticulos(carrito)).toBe(3); // 2 alfajores + 1 producto por kilo
  });

  it('no supera el stock disponible', () => {
    let carrito: LineaCarrito[] = [];
    for (let i = 0; i < 5; i++) carrito = reducirCarrito(carrito, { tipo: 'agregar', producto: alfajor });
    expect(carrito[0]?.cantidadMilesimas).toBe(3000);
    expect(puedeAumentar(carrito[0]!)).toBe(false);
    expect(reducirCarrito(carrito, { tipo: 'aumentar', id: 1 })[0]?.cantidadMilesimas).toBe(3000);
  });

  it('no agrega productos sin stock', () => {
    const agotado = producto({ id: 3, stockMilesimas: 0 });
    expect(reducirCarrito([], { tipo: 'agregar', producto: agotado })).toEqual([]);
  });

  it('quita la línea al llegar a cero y vacía el carrito', () => {
    let carrito = reducirCarrito([], { tipo: 'agregar', producto: alfajor });
    carrito = reducirCarrito(carrito, { tipo: 'disminuir', id: 1 });
    expect(carrito).toEqual([]);
    carrito = reducirCarrito([], { tipo: 'agregar', producto: alfajor });
    expect(reducirCarrito(carrito, { tipo: 'vaciar' })).toEqual([]);
  });
});

describe('estado de stock', () => {
  const normal = producto({ id: 4, stockMilesimas: 10000, stockMinimoMilesimas: 5000 });
  const bajo = producto({ id: 5, stockMilesimas: 3000, stockMinimoMilesimas: 5000 });
  const agotado = producto({ id: 6, stockMilesimas: 0, stockMinimoMilesimas: 5000 });
  const sinMinimo = producto({ id: 7, stockMilesimas: 1000 });

  it('clasifica según el stock mínimo', () => {
    expect(obtenerEstadoStock(normal).clase).toBe('stock-normal');
    expect(obtenerEstadoStock(bajo).clase).toBe('stock-bajo');
    expect(obtenerEstadoStock(agotado).clase).toBe('sin-stock');
    expect(esStockBajo(sinMinimo)).toBe(false);
    expect(estaSinStock(agotado)).toBe(true);
  });

  it('ordena la reposición: primero sin stock, después menor stock', () => {
    const otroBajo = producto({ id: 8, stockMilesimas: 1000, stockMinimoMilesimas: 5000 });
    expect(productosAReponer([normal, bajo, otroBajo, agotado]).map((p) => p.id)).toEqual([6, 8, 5]);
  });
});

describe('paginación', () => {
  it('calcula páginas y corrige una página que ya no existe', () => {
    expect(totalDePaginas(0, 10)).toBe(1);
    expect(totalDePaginas(21, 10)).toBe(3);
    expect(paginaValida(5, 3)).toBe(3);
    expect(paginaValida(0, 3)).toBe(1);
    expect(paginar([1, 2, 3, 4, 5], 2, 2)).toEqual([3, 4]);
  });

  it('muestra puntos suspensivos en listas largas', () => {
    expect(obtenerPaginasVisibles(1, 5)).toEqual([1, 2, 3, 4, 5]);
    expect(obtenerPaginasVisibles(10, 20)).toEqual([1, '...', 9, 10, 11, '...', 20]);
  });
});

describe('búsqueda', () => {
  it('ignora mayúsculas y acentos', () => {
    expect(normalizar('  Limón  ')).toBe('limon');
    expect(coincide('limon', 'Caramelo de Limón')).toBe(true);
    expect(coincide('ALFA', null, 'alfajor')).toBe(true);
    expect(coincide('xyz', 'alfajor')).toBe(false);
    expect(coincide('', 'cualquiera')).toBe(true);
  });

  it('muestra la hora en formato de 24 horas', () => {
    const tarde = new Date(2026, 11, 14, 14, 5).toISOString();
    const mediodia = new Date(2026, 11, 14, 12, 26).toISOString();
    expect(horaCorta(tarde)).toBe('14:05');
    expect(horaCorta(mediodia)).toBe('12:26');
  });
});

describe('lector de códigos y teclado de la venta', () => {
  const lista = [
    producto({ id: 1, codigo: '7790040123456', nombre: 'Alfajor triple' }),
    producto({ id: 2, codigo: 'QUESO-01', nombre: 'Queso cremoso', unidadVenta: 'KG' }),
    producto({ id: 3, codigo: '7790895000997', nombre: 'Coca-Cola 500 ml' }),
    producto({ id: 4, codigo: '7790895001239', nombre: 'Coca-Cola 2,25 l' }),
  ];

  it('interpreta "N*" como cantidad y el resto como código o búsqueda', async () => {
    const { interpretarEntrada } = await import('../src/renderer/features/venta/escaneo');
    expect(interpretarEntrada('6*7790040123456')).toEqual({ multiplicador: 6, termino: '7790040123456' });
    expect(interpretarEntrada(' 2 * queso ')).toEqual({ multiplicador: 2, termino: 'queso' });
    expect(interpretarEntrada('alfajor')).toEqual({ multiplicador: 1, termino: 'alfajor' });
    expect(interpretarEntrada('0*x').multiplicador).toBe(1);
  });

  it('Enter agrega el código exacto o el único resultado; si hay varios, ninguno', async () => {
    const { productoParaEnter } = await import('../src/renderer/features/venta/escaneo');
    expect(productoParaEnter(lista, '7790040123456')?.id).toBe(1);
    expect(productoParaEnter(lista, 'queso-01')?.id).toBe(2);
    expect(productoParaEnter(lista, 'alfajor')?.id).toBe(1);
    expect(productoParaEnter(lista, 'coca')).toBeNull();
    expect(productoParaEnter(lista, '')).toBeNull();
  });

  it('las líneas del carrito toman el precio actual y pierden productos dados de baja', async () => {
    const { actualizarLineas, disponibleParaAgregar } = await import('../src/renderer/features/venta/carrito');
    const lineas = [
      { producto: lista[0]!, cantidadMilesimas: 2000 },
      { producto: lista[2]!, cantidadMilesimas: 1000 },
    ];
    const nuevos = new Map([
      [1, { ...lista[0]!, precioCentavos: 999 }],
      [3, { ...lista[2]!, eliminado: true }],
    ]);
    const actualizadas = actualizarLineas(lineas, nuevos);
    expect(actualizadas).toHaveLength(1);
    expect(actualizadas[0]?.producto.precioCentavos).toBe(999);
    expect(disponibleParaAgregar(lineas, lista[0]!)).toBe(8000);
  });
});

describe('períodos de las estadísticas', () => {
  it('calcula los rangos rápidos a partir de hoy', async () => {
    const { rangoDePeriodo, diaCorto } = await import('../src/renderer/features/administracion/periodos');
    const hoy = new Date(2026, 0, 3, 15); // sábado 3 de enero de 2026
    expect(rangoDePeriodo('Hoy', hoy)).toEqual({ desde: '2026-01-03', hasta: '2026-01-03' });
    expect(rangoDePeriodo('Ayer', hoy)).toEqual({ desde: '2026-01-02', hasta: '2026-01-02' });
    expect(rangoDePeriodo('Últimos 7 días', hoy)).toEqual({ desde: '2025-12-28', hasta: '2026-01-03' });
    expect(rangoDePeriodo('Este mes', hoy)).toEqual({ desde: '2026-01-01', hasta: '2026-01-03' });
    expect(rangoDePeriodo('Mes anterior', hoy)).toEqual({ desde: '2025-12-01', hasta: '2025-12-31' });
    expect(diaCorto('2026-01-03')).toMatch(/^sáb 03\/01$/);
  });
});

describe('copias de seguridad: textos de la pantalla', async () => {
  const { haceCuanto, tamanoLegible } = await import('../src/renderer/features/respaldos/formato');

  it('tamaños legibles', () => {
    expect(tamanoLegible(null)).toBe('—');
    expect(tamanoLegible(300)).toBe('1 KB');
    expect(tamanoLegible(5 * 1024 * 1024 + 300 * 1024)).toBe('5,3 MB');
    expect(tamanoLegible(2.5 * 1024 ** 3)).toBe('2,5 GB');
  });

  it('hace cuánto', () => {
    const ahora = Date.parse('2026-12-15T12:00:00Z');
    expect(haceCuanto('2026-12-15T11:59:50Z', ahora)).toBe('recién');
    expect(haceCuanto('2026-12-15T11:40:00Z', ahora)).toBe('hace 20 min');
    expect(haceCuanto('2026-12-15T07:00:00Z', ahora)).toBe('hace 5 h');
    expect(haceCuanto('2026-12-14T10:00:00Z', ahora)).toBe('hace 1 día');
    expect(haceCuanto('2026-12-10T12:00:00Z', ahora)).toBe('hace 5 días');
  });
});
