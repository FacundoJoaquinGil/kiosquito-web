import type { Producto } from "../../types/producto";

import {
  estaPorVencer,
  obtenerEstadoStock,
} from "../../utils/stockUtils";

import "./Estilos/productoStockRow.css";

interface ProductoStockRowProps {
  producto: Producto;
}

const ProductoStockRow = ({
  producto,
}: ProductoStockRowProps) => {
  const estado = obtenerEstadoStock(producto);

  return (
    <tr className="producto-stock-row">

      {/* CÓDIGO */}
      <td>
        <span className="producto-codigo">
          {producto.codigo}
        </span>
      </td>

      {/* PRODUCTO */}
      <td>
        <div className="producto-nombre-container">
          <strong className="producto-nombre">
            {producto.nombre}
          </strong>

          {estaPorVencer(producto.fechaVencimiento) && (
            <span className="producto-vencimiento">
              Vence pronto
            </span>
          )}
        </div>
      </td>

      {/* MARCA */}
      <td>
        <span className="producto-dato">
          {producto.marca}
        </span>
      </td>

      {/* RUBRO */}
      <td>
        <span className="producto-dato">
          {producto.rubro}
        </span>
      </td>

      {/* STOCK */}
      <td>
        <strong
          className={`producto-stock producto-stock--${estado.clase}`}
        >
          {producto.stockActual}
        </strong>
      </td>

      {/* UNIDAD */}
      <td>
        <span className="producto-dato">
          {producto.unidadMedida}
        </span>
      </td>

      {/* VENTA */}
      <td>
        <strong className="producto-precio-venta">
          $
          {producto.precioVenta.toLocaleString("es-AR")}
        </strong>
      </td>

      {/* ESTADO */}
      <td>
        <span
          className={`producto-estado producto-estado--${estado.clase}`}
        >
          <span className="producto-estado-indicador" />
          {estado.texto}
        </span>
      </td>

    </tr>
  );
};

export default ProductoStockRow;