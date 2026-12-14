import type { Producto } from '../../../../shared/modelos';
import ProductoCard from './ProductoCard';
import ProductosVacios from './ProductosVacios';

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
  if (cargando) return null;

  if (productos.length === 0) {
    return <ProductosVacios catalogoVacio={catalogoVacio} busqueda={busqueda} categoria={categoria} onLimpiar={onLimpiar} />;
  }

  return (
    <div className="productos-grid">
      {productos.map((producto) => (
        <ProductoCard key={producto.id} producto={producto} onAgregar={onAgregar} />
      ))}
    </div>
  );
}
