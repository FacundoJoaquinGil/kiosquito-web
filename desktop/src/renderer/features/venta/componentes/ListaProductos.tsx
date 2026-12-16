import type { Producto } from '../../../../shared/modelos';
import { useDeAPoco } from '../../../ui/useDeAPoco';
import ProductoCard from './ProductoCard';
import ProductosVacios from './ProductosVacios';

/** Tarjetas por tanda: llenan varias pantallas y se dibujan al instante aun en una PC modesta. */
const TANDA = 60;

interface ListaProductosProps {
  productos: Producto[];
  cargando: boolean;
  catalogoVacio: boolean;
  busqueda: string;
  categoria: string;
  onAgregar: (producto: Producto) => void;
  onLimpiar: () => void;
}

export default function ListaProductos({
  productos,
  cargando,
  catalogoVacio,
  busqueda,
  categoria,
  onAgregar,
  onLimpiar,
}: ListaProductosProps) {
  const { visibles, hayMas, restantes, centinela, mostrarMas } = useDeAPoco(productos, TANDA);
  if (cargando) return null;

  if (productos.length === 0) {
    return <ProductosVacios catalogoVacio={catalogoVacio} busqueda={busqueda} categoria={categoria} onLimpiar={onLimpiar} />;
  }

  return (
    <div className="productos-grid">
      {visibles.map((producto) => (
        <ProductoCard key={producto.id} producto={producto} onAgregar={onAgregar} />
      ))}
      {hayMas && (
        <div ref={centinela} className="productos-grid__mas">
          <button type="button" onClick={mostrarMas}>
            Mostrar más ({restantes.toLocaleString('es-AR')} restantes)
          </button>
          <span>o escribí en el buscador para encontrarlo más rápido</span>
        </div>
      )}
    </div>
  );
}
