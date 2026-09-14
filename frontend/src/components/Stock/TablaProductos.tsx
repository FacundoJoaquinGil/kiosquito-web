import type { Producto } from "../../types/producto";

import ProductoStockRow from "./ProductoStockRow";

import "./Estilos/tablaProductos.css";

type FiltroStock =
  | "Todos"
  | "Bajo"
  | "Sin stock"
  | "Por vencer";

interface TablaProductosProps {
  productos: Producto[];
  busqueda: string;
  filtroActivo: FiltroStock;
}

const TablaProductos = ({
  productos,
  busqueda,
  filtroActivo,
}: TablaProductosProps) => {

  const productosFiltrados = productos.filter(
    (producto) => {

      const texto = busqueda
        .toLowerCase()
        .trim();

      const coincideBusqueda =
        producto.nombre.toLowerCase().includes(texto) ||
        producto.codigo.toLowerCase().includes(texto) ||
        producto.marca.toLowerCase().includes(texto);

      if (!coincideBusqueda) {
        return false;
      }

      if (filtroActivo === "Bajo") {
        return (
          producto.stockActual > 0 &&
          producto.stockActual <= producto.stockMinimo
        );
      }

      if (filtroActivo === "Sin stock") {
        return producto.stockActual === 0;
      }

      if (filtroActivo === "Por vencer") {

        if (!producto.fechaVencimiento) {
          return false;
        }

        const hoy = new Date();

        const vencimiento = new Date(
          producto.fechaVencimiento
        );

        const diferencia =
          vencimiento.getTime() -
          hoy.getTime();

        const dias =
          diferencia /
          (1000 * 60 * 60 * 24);

        return dias >= 0 && dias <= 15;
      }

      return true;
    }
  );

  return (
    <div className="tabla-productos-container">

      <table className="tabla-productos">

        <thead>
          <tr>
            <th>CÓDIGO</th>
            <th>PRODUCTO</th>
            <th>MARCA</th>
            <th>RUBRO</th>
            <th>STOCK</th>
            <th>UNIDAD</th>
            <th>VENTA</th>
            <th>ESTADO</th>
          </tr>
        </thead>

        <tbody>

          {productosFiltrados.length > 0 ? (

            productosFiltrados.map((producto) => (
              <ProductoStockRow
                key={producto.id}
                producto={producto}
              />
            ))

          ) : (

            <tr>
              <td
                colSpan={8}
                className="tabla-productos-vacia"
              >
                <div>

                  <span>⌕</span>

                  <strong>
                    No encontramos ese producto
                  </strong>

                  <p>
                    No hay productos que coincidan
                    {busqueda
                      ? ` con "${busqueda}".`
                      : "."}
                  </p>

                </div>
              </td>
            </tr>

          )}

        </tbody>

      </table>

    </div>
  );
};

export default TablaProductos;