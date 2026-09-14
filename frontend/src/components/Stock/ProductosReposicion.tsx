import type { Producto } from "../../types/producto";

import "./Estilos/productosReposicion.css";

interface ProductosReposicionProps {
  productos: Producto[];
}

const ProductosReposicion = ({
  productos,
}: ProductosReposicionProps) => {

  const productosReposicion =
    productos.filter(
      (producto) =>
        producto.stockActual <=
        producto.stockMinimo
    );

  if (productosReposicion.length === 0) {
    return null;
  }

  return (
    <section className="productos-reposicion">

      <div className="reposicion-header">

        <div>
          <h2>
            Productos que necesitan reposición
          </h2>

          <p>
            Revisá estos productos para mantener
            el inventario disponible.
          </p>
        </div>

        <span className="reposicion-icono">
          ▣
        </span>

      </div>

      <div className="reposicion-lista">

        {productosReposicion.map(
          (producto) => {

            return (
              <div
                key={producto.id}
                className="reposicion-producto"
              >

                <div className="reposicion-indicador" />

                <div className="reposicion-info">

                  <strong>
                    {producto.nombre}
                  </strong>

                  <span>
                    Quedan{" "}
                    {producto.stockActual}{" "}
                    {producto.unidadMedida.toLowerCase()}
                  </span>

                </div>

                <span className="reposicion-faltante">
                  →
                </span>

              </div>
            );
          }
        )}

      </div>

    </section>
  );
};

export default ProductosReposicion;