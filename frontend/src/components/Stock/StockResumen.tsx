import "./Estilos/stockResumen.css";

interface StockResumenProps {
  totalProductos: number;
  stockBajo: number;
  sinStock: number;
  porVencer: number;
}

const StockResumen = ({
  totalProductos,
  stockBajo,
  sinStock,
  porVencer,
}: StockResumenProps) => {
  return (
    <section className="stock-resumen">

      <article className="stock-resumen-card">
        <div className="stock-resumen-icono stock-resumen-icono--productos">
          ▣
        </div>

        <div className="stock-resumen-contenido">
          <strong>{totalProductos}</strong>
          <span>Productos</span>
        </div>
      </article>

      <article className="stock-resumen-card">
        <div className="stock-resumen-icono stock-resumen-icono--warning">
          △
        </div>

        <div className="stock-resumen-contenido">
          <strong>{stockBajo}</strong>
          <span>Stock bajo</span>
        </div>
      </article>

      <article className="stock-resumen-card">
        <div className="stock-resumen-icono stock-resumen-icono--danger">
          ×
        </div>

        <div className="stock-resumen-contenido">
          <strong>{sinStock}</strong>
          <span>Sin stock</span>
        </div>
      </article>

      <article className="stock-resumen-card">
        <div className="stock-resumen-icono stock-resumen-icono--expiration">
          ◫
        </div>

        <div className="stock-resumen-contenido">
          <strong>{porVencer}</strong>
          <span>Por vencer</span>
        </div>
      </article>

    </section>
  );
};

export default StockResumen;