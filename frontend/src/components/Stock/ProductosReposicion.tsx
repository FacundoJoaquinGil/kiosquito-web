import type { Producto } from "../../types/producto";

import "./Estilos/productosReposicion.css";
import { necesitaReposicion } from "../../utils/stockUtils";

interface ProductosReposicionProps {
  productos: Producto[];
  onVerTodos: () => void;
  onProductoClick: (producto: Producto) => void;
}

const ProductosReposicion = ({
  productos,
  onVerTodos,
  onProductoClick,
}: ProductosReposicionProps) => {
  const productosReposicion = productos
    .filter((producto) => necesitaReposicion(producto))
    .sort((a, b) => {
      // Primero los que están sin stock
      if (a.stockActual === 0 && b.stockActual !== 0) {
        return -1;
      }

      if (a.stockActual !== 0 && b.stockActual === 0) {
        return 1;
      }

      // Después, menor stock primero
      return a.stockActual - b.stockActual;
    });

  if (productosReposicion.length === 0) {
    return null;
  }

  const productosVisibles = productosReposicion.slice(0, 6);

  const hayMasProductos = productosReposicion.length > 6;

  return (
    <section className="productos-reposicion">
      <div className="reposicion-header">
        <div>
          <h2>Productos que necesitan reposición</h2>

          <p>
            Revisá estos productos para mantener
            el inventario disponible.
          </p>
        </div>

        {hayMasProductos && (
          <button
            type="button"
            className="reposicion-ver-todos"
            onClick={onVerTodos}
          >
            Ver todos
            <span>→</span>
          </button>
        )}
      </div>

      <div className="reposicion-lista">
        {productosVisibles.map((producto) => {
          const sinStock = producto.stockActual === 0;

          return (
            <div
              key={producto.id}
              className="reposicion-producto"
              onClick={() => onProductoClick(producto)}
            >
              <div
                className={`reposicion-indicador ${
                  sinStock
                    ? "reposicion-indicador--danger"
                    : ""
                }`}
              />

              <div className="reposicion-info">
                <strong>{producto.nombre}</strong>

                <span
                  className={
                    sinStock
                      ? "reposicion-stock--danger"
                      : ""
                  }
                >
                  {sinStock
                    ? "Sin stock"
                    : `Quedan ${
                        producto.stockActual
                      } ${producto.unidadMedida.toLowerCase()}`}
                </span>
              </div>

              <span className="reposicion-flecha">
                →
              </span>
            </div>
          );
        })}
      </div>
    </section>
  );
};

export default ProductosReposicion;