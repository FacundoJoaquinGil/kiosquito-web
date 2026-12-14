import { FILTROS_STOCK, type FiltroStock } from '../useStock';
import '../estilos/stockFiltros.css';

interface StockFiltrosProps {
  filtroActivo: FiltroStock;
  onFiltroChange: (filtro: FiltroStock) => void;
  /** «Dados de baja» solo aparece para el propietario y si hay alguno. */
  mostrarBajas: boolean;
}

export default function StockFiltros({ filtroActivo, onFiltroChange, mostrarBajas }: StockFiltrosProps) {
  const filtros = FILTROS_STOCK.filter((f) => f !== 'Dados de baja' || mostrarBajas || filtroActivo === f);
  return (
    <div className="stock-filtros">
      {filtros.map((filtro) => (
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
