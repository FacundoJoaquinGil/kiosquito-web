import "./Estilos/stockFiltros.css";

type FiltroStock =
  | "Todos"
  | "Bajo"
  | "Sin stock"
  | "Por vencer";

interface StockFiltrosProps {
  filtroActivo: FiltroStock;
  onFiltroChange: (filtro: FiltroStock) => void;
}

const StockFiltros = ({
  filtroActivo,
  onFiltroChange,
}: StockFiltrosProps) => {
  const filtros: FiltroStock[] = [
    "Todos",
    "Bajo",
    "Sin stock",
    "Por vencer",
  ];

  return (
    <div className="stock-filtros">

      {filtros.map((filtro) => (
        <button
          key={filtro}
          type="button"
          className={`stock-filtro ${
            filtroActivo === filtro
              ? "stock-filtro--activo"
              : ""
          }`}
          onClick={() => onFiltroChange(filtro)}
        >
          {filtro}
        </button>
      ))}

    </div>
  );
};

export default StockFiltros;