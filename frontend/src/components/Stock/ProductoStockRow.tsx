import type { Producto } from "../../types/producto";
import "./Estilos/productoStockRow.css";

interface ProductoStockRowProps {
  producto: Producto;
}

const ProductoStockRow = ({
  producto,
}: ProductoStockRowProps) => {

  const getEstado = () => {
    if (producto.stockActual === 0) {
      return {
        texto: "Sin stock",
        clase: "sin-stock",
      };
    }

    if (producto.stockActual <= producto.stockMinimo) {
      return {
        texto: "Stock bajo",
        clase: "stock-bajo",
      };
    }

    return {
      texto: "Stock normal",
      clase: "stock-normal",
    };
  };

  const estaPorVencer = () => {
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
  };

  const estado = getEstado();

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

          {estaPorVencer() && (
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