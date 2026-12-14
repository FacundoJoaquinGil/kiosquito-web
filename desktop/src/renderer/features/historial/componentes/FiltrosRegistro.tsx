import { FILTROS_REGISTRO, type FiltroRegistro } from '../useRegistro';

interface FiltrosRegistroProps {
  filtroActivo: FiltroRegistro;
  onCambiar: (filtro: FiltroRegistro) => void;
}

export default function FiltrosRegistro({ filtroActivo, onCambiar }: FiltrosRegistroProps) {
  return (
    <div className="filtros">
      {FILTROS_REGISTRO.map((filtro) => (
        <button
          key={filtro}
          type="button"
          className={`filtro-btn ${filtroActivo === filtro ? 'active' : ''}`}
          aria-pressed={filtroActivo === filtro}
          onClick={() => onCambiar(filtro)}
        >
          {filtro}
        </button>
      ))}
    </div>
  );
}
