import '../estilos/stockHeader.css';

interface Props {
  propietario: boolean;
  onNuevoProducto: () => void;
  onCategorias: () => void;
}

export default function StockHeader({ propietario, onNuevoProducto, onCategorias }: Props) {
  return (
    <section className="stock-header">
      <div className="stock-header-info">
        <span className="stock-section-label">Inventario</span>
        <h1>Stock</h1>
        <p>
          {propietario
            ? 'Administrá los productos, precios y cantidades de tu negocio.'
            : 'Consultá el stock y registrá la mercadería que llega.'}
        </p>
      </div>

      {propietario && (
        <div className="stock-header-acciones">
          <button type="button" className="boton boton--secundario" onClick={onCategorias}>
            Categorías
          </button>
          <button type="button" className="stock-new-button" onClick={onNuevoProducto}>
            <span>+</span>
            Nuevo producto
          </button>
        </div>
      )}
    </section>
  );
}
