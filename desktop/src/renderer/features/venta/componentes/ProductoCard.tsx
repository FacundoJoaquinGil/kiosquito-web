import { formatearDinero } from '../../../../shared/dinero';
import type { Producto } from '../../../../shared/modelos';
import '../estilos/ProductoCard.css';

interface ProductoCardProps {
  producto: Producto;
  onAgregar: (producto: Producto) => void;
}

export default function ProductoCard({ producto, onAgregar }: ProductoCardProps) {
  const sinStock = producto.stockMilesimas <= 0;
  const etiqueta = sinStock ? 'Sin stock' : producto.categoria;
  const precio = `${formatearDinero(producto.precioCentavos)}${producto.unidadVenta === 'KG' ? ' / kg' : ''}`;

  return (
    <button
      type="button"
      className="producto-card"
      onClick={() => onAgregar(producto)}
      disabled={sinStock}
      aria-label={`Agregar ${producto.nombre} al carrito`}
    >
      {etiqueta && <span className="producto-categoria">{etiqueta}</span>}
      <h3>{producto.nombre}</h3>
      <div className="producto-footer">
        <strong className="producto-precio">{precio}</strong>
        <span className="agregar-btn" aria-hidden="true">
          +
        </span>
      </div>
    </button>
  );
}
