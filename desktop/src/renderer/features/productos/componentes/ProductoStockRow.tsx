import { formatearCantidad, formatearDinero } from '../../../../shared/dinero';
import type { Producto } from '../../../../shared/modelos';
import { obtenerEstadoStock } from '../estadoStock';
import '../estilos/productoStockRow.css';

interface ProductoStockRowProps {
  producto: Producto;
  onClick: (producto: Producto) => void;
}

export default function ProductoStockRow({ producto, onClick }: ProductoStockRowProps) {
  const estado = obtenerEstadoStock(producto);

  return (
    <tr
      className="producto-stock-row"
      onClick={() => onClick(producto)}
      onKeyDown={(evento) => {
        if (evento.key === 'Enter') onClick(producto);
      }}
      tabIndex={0}
    >
      <td>
        <span className="producto-codigo">{producto.codigo}</span>
      </td>
      <td>
        <div className="producto-nombre-container">
          <strong className="producto-nombre">{producto.nombre}</strong>
        </div>
      </td>
      <td>
        <span className="producto-dato">{producto.categoria ?? '—'}</span>
      </td>
      <td>
        <strong className={`producto-stock producto-stock--${estado.clase}`}>
          {formatearCantidad(producto.stockMilesimas, producto.unidadVenta)}
        </strong>
      </td>
      <td>
        <strong className="producto-precio-venta">
          {formatearDinero(producto.precioCentavos)}
          {producto.unidadVenta === 'KG' && <small className="producto-precio-kg">/kg</small>}
        </strong>
      </td>
      <td>
        <span className={`producto-estado producto-estado--${estado.clase}`}>
          <span className="producto-estado-indicador" />
          {estado.texto}
        </span>
      </td>
    </tr>
  );
}
