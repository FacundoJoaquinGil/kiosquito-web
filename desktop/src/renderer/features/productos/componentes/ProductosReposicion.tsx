import { formatearCantidad } from '../../../../shared/dinero';
import type { Producto } from '../../../../shared/modelos';
import { estaSinStock, productosAReponer } from '../estadoStock';
import '../estilos/productosReposicion.css';

interface ProductosReposicionProps {
  productos: Producto[];
  onVerTodos: () => void;
  onProductoClick: (producto: Producto) => void;
}

const VISIBLES = 6;

export default function ProductosReposicion({ productos, onVerTodos, onProductoClick }: ProductosReposicionProps) {
  const aReponer = productosAReponer(productos);
  if (aReponer.length === 0) return null;

  return (
    <section className="productos-reposicion">
      <div className="reposicion-header">
        <div>
          <h2>Productos que necesitan reposición</h2>
          <p>Revisá estos productos para mantener el inventario disponible.</p>
        </div>

        {aReponer.length > VISIBLES && (
          <button type="button" className="reposicion-ver-todos" onClick={onVerTodos}>
            Ver todos
            <span>→</span>
          </button>
        )}
      </div>

      <div className="reposicion-lista">
        {aReponer.slice(0, VISIBLES).map((producto) => {
          const sinStock = estaSinStock(producto);
          return (
            <button type="button" key={producto.id} className="reposicion-producto" onClick={() => onProductoClick(producto)}>
              <div className={`reposicion-indicador ${sinStock ? 'reposicion-indicador--danger' : ''}`} />
              <div className="reposicion-info">
                <strong>{producto.nombre}</strong>
                <span className={sinStock ? 'reposicion-stock--danger' : ''}>
                  {sinStock ? 'Sin stock' : `Quedan ${formatearCantidad(producto.stockMilesimas, producto.unidadVenta)}`}
                </span>
              </div>
              <span className="reposicion-flecha">→</span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
