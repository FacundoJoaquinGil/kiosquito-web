import "./Estilos/stockHeader.css";
interface StockHeaderProps {
  onNuevoProducto: () => void;
}

const StockHeader = ({
  onNuevoProducto,
}: StockHeaderProps) => {
  return (
    <section className="stock-header">
      <div className="stock-header-info">
        <span className="stock-section-label">
          Inventario
        </span>

        <h1>Stock</h1>

        <p>
          Administrá los productos, precios y cantidades de tu negocio.
        </p>
      </div>

      <button
        type="button"
        className="stock-new-button"
        onClick={onNuevoProducto}
      >
        <span>+</span>
        Nuevo producto
      </button>
    </section>
  );
};

export default StockHeader;