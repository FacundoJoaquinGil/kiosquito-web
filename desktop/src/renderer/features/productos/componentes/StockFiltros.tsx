import { FILTROS_STOCK, type FiltroStock } from '../useStock';
import '../estilos/stockFiltros.css';

interface StockFiltrosProps {
  filtroActivo: FiltroStock;
  onFiltroChange: (filtro: FiltroStock) => void;
}

export default function StockFiltros({ filtroActivo, onFiltroChange }: StockFiltrosProps) {
  return (
    <div className="stock-filtros">
      {FILTROS_STOCK.map((filtro) => (
        <button
          key={filtro}
          type="button"
          className={`stock-filtro ${filtroActivo === filtro ? 'stock-filtro--activo' : ''}`}
          aria-pressed={filtroActivo === filtro}
          onClick={() => onFiltroChange(filtro)}
        >
          {filtro}
        </button>
      ))}
    </div>
  );
}
