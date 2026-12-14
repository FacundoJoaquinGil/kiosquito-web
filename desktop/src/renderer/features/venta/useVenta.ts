import { useMemo, useReducer, useState } from 'react';

import type { MetodoPago, Producto } from '../../../shared/modelos';
import { listarProductos } from '../../api/fuentes';
import { useDatos } from '../../api/useDatos';
import { coincide } from '../../ui/texto';
import { cantidadArticulos, reducirCarrito, totalCarrito } from './carrito';

export const TODAS = 'Todas';

export function useVenta() {
  const { datos: productos, cargando } = useDatos<Producto[]>(listarProductos, []);
  const [busqueda, setBusqueda] = useState('');
  const [categoria, setCategoria] = useState(TODAS);
  const [carrito, despachar] = useReducer(reducirCarrito, []);
  const [metodoPago, setMetodoPago] = useState<MetodoPago>('EFECTIVO');
  const [finalizando, setFinalizando] = useState(false);

  const disponibles = useMemo(() => productos.filter((producto) => producto.activo && !producto.eliminado), [productos]);

  const categorias = useMemo(() => {
    const nombres = new Set<string>();
    for (const producto of disponibles) if (producto.categoria) nombres.add(producto.categoria);
    return [TODAS, ...[...nombres].sort((a, b) => a.localeCompare(b, 'es'))];
  }, [disponibles]);

  const productosFiltrados = useMemo(
    () =>
      disponibles.filter(
        (producto) =>
          (categoria === TODAS || producto.categoria === categoria) &&
          coincide(busqueda, producto.nombre, producto.codigo),
      ),
    [disponibles, busqueda, categoria],
  );

  const cancelarVenta = () => {
    despachar({ tipo: 'vaciar' });
    setMetodoPago('EFECTIVO');
    setFinalizando(false);
  };

  return {
    cargando,
    catalogoVacio: !cargando && disponibles.length === 0,
    busqueda,
    setBusqueda,
    categoria,
    setCategoria,
    categorias,
    productosFiltrados,
    carrito,
    despachar,
    total: totalCarrito(carrito),
    articulos: cantidadArticulos(carrito),
    metodoPago,
    setMetodoPago,
    finalizando,
    setFinalizando,
    cancelarVenta,
  };
}
