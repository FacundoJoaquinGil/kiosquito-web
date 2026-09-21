import type { Producto } from "../../types/producto";
import ProductoStockRow from "./ProductoStockRow";
import IconoBusqueda from "../IconoBusqueda/IconoBusqueda";
import "./Estilos/tablaProductos.css";

interface TablaProductosProps {
  productos: Producto[];
  busqueda: string;
  cargandoProductos: boolean;
  onLimpiarBusqueda: () => void;
  onProductoClick: (producto: Producto) => void;
}

const TablaProductos = ({
  productos,
  busqueda,
  cargandoProductos,
  onLimpiarBusqueda,
  onProductoClick,
}: TablaProductosProps) => {
  const FILAS_POR_PAGINA = 10;

  const filasVacias = Math.max(
    0,
    FILAS_POR_PAGINA - productos.length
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
          {cargandoProductos ? (
            Array.from({ length: FILAS_POR_PAGINA }).map(
              (_, index) => (
                <tr
                  key={`skeleton-${index}`}
                  className="tabla-productos-skeleton-row"
                >
                  <td>
                    <div className="tabla-productos-skeleton tabla-productos-skeleton--codigo" />
                  </td>

                  <td>
                    <div className="tabla-productos-skeleton tabla-productos-skeleton--producto" />
                  </td>

                  <td>
                    <div className="tabla-productos-skeleton tabla-productos-skeleton--marca" />
                  </td>

                  <td>
                    <div className="tabla-productos-skeleton tabla-productos-skeleton--rubro" />
                  </td>

                  <td>
                    <div className="tabla-productos-skeleton tabla-productos-skeleton--stock" />
                  </td>

                  <td>
                    <div className="tabla-productos-skeleton tabla-productos-skeleton--unidad" />
                  </td>

                  <td>
                    <div className="tabla-productos-skeleton tabla-productos-skeleton--venta" />
                  </td>

                  <td>
                    <div className="tabla-productos-skeleton tabla-productos-skeleton--estado" />
                  </td>
                </tr>
              )
            )
          ) : productos.length > 0 ? (
            <>
              {productos.map((producto) => (
                <ProductoStockRow
                  key={producto.id}
                  producto={producto}
                  onClick={onProductoClick}
                />
              ))}

              {Array.from({
                length: filasVacias,
              }).map((_, index) => (
                <tr
                  key={`fila-vacia-${index}`}
                  className="producto-stock-row producto-stock-row--vacia"
                >
                  <td colSpan={8}></td>
                </tr>
              ))}
            </>
          ) : (
            <tr>
              <td
                colSpan={8}
                className="tabla-productos-vacia"
              >
                <div>
                  <IconoBusqueda size="small" />

                  <strong>
                    No encontramos ese producto
                  </strong>

                  <p>
                    No hay productos que coincidan
                    {busqueda
                      ? ` con "${busqueda}".`
                      : "."}
                  </p>

                  {busqueda && (
                    <button
                      type="button"
                      className="btn-limpiar-busqueda"
                      onClick={onLimpiarBusqueda}
                    >
                      Limpiar búsqueda
                    </button>
                  )}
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