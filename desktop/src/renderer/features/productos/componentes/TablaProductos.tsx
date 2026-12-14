import type { Producto } from '../../../../shared/modelos';
import IconoBusqueda from '../../../ui/IconoBusqueda';
import { PRODUCTOS_POR_PAGINA } from '../useStock';
import ProductoStockRow from './ProductoStockRow';
import '../estilos/tablaProductos.css';

interface TablaProductosProps {
  productos: Producto[];
  cargando: boolean;
  catalogoVacio: boolean;
  puedeCrear: boolean;
  onCrear: () => void;
  busqueda: string;
  onLimpiarBusqueda: () => void;
  onProductoClick: (producto: Producto) => void;
}

const COLUMNAS = ['CÓDIGO', 'PRODUCTO', 'CATEGORÍA', 'STOCK', 'PRECIO', 'ESTADO'];
const ESQUELETO = ['codigo', 'producto', 'rubro', 'stock', 'venta', 'estado'];

export default function TablaProductos({
  productos,
  cargando,
  catalogoVacio,
  puedeCrear,
  onCrear,
  busqueda,
  onLimpiarBusqueda,
  onProductoClick,
}: TablaProductosProps) {
  const filasVacias = Math.max(0, PRODUCTOS_POR_PAGINA - productos.length);

  return (
    <div className="tabla-productos-container">
      <table className="tabla-productos">
        <thead>
          <tr>
            {COLUMNAS.map((columna) => (
              <th key={columna}>{columna}</th>
            ))}
          </tr>
        </thead>

        <tbody>
          {cargando ? (
            Array.from({ length: PRODUCTOS_POR_PAGINA }, (_, fila) => (
              <tr key={`esqueleto-${fila}`} className="tabla-productos-skeleton-row">
                {ESQUELETO.map((clase) => (
                  <td key={clase}>
                    <div className={`tabla-productos-skeleton tabla-productos-skeleton--${clase}`} />
                  </td>
                ))}
              </tr>
            ))
          ) : productos.length > 0 ? (
            <>
              {productos.map((producto) => (
                <ProductoStockRow key={producto.id} producto={producto} onClick={onProductoClick} />
              ))}
              {Array.from({ length: filasVacias }, (_, indice) => (
                <tr key={`vacia-${indice}`} className="producto-stock-row producto-stock-row--vacia" aria-hidden="true">
                  <td colSpan={COLUMNAS.length}></td>
                </tr>
              ))}
            </>
          ) : (
            <tr>
              <td colSpan={COLUMNAS.length} className="tabla-productos-vacia">
                <div>
                  <IconoBusqueda size="small" />
                  {catalogoVacio ? (
                    <>
                      <strong>Todavía no hay productos cargados</strong>
                      {puedeCrear ? (
                        <>
                          <p>Cargá el primero: nombre, precio y stock inicial.</p>
                          <button type="button" className="btn-limpiar-busqueda" onClick={onCrear}>
                            + Nuevo producto
                          </button>
                        </>
                      ) : (
                        <p>El propietario carga los productos desde esta pantalla.</p>
                      )}
                    </>
                  ) : (
                    <>
                      <strong>No encontramos ese producto</strong>
                      <p>No hay productos que coincidan{busqueda ? ` con "${busqueda}".` : '.'}</p>
                      {busqueda && (
                        <button type="button" className="btn-limpiar-busqueda" onClick={onLimpiarBusqueda}>
                          Limpiar búsqueda
                        </button>
                      )}
                    </>
                  )}
                </div>
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
