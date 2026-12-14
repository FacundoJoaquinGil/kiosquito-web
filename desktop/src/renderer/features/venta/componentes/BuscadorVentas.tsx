import lupa from '../../../assets/iconos/lupa.svg';
import '../estilos/BuscadorVentas.css';

interface BuscadorVentasProps {
  value: string;
  onChange: (valor: string) => void;
}

export default function BuscadorVentas({ value, onChange }: BuscadorVentasProps) {
  return (
    <div className="ventas-buscador">
      <span className="buscador-icono">
        <img src={lupa} alt="" aria-hidden="true" />
      </span>

      <input
        type="text"
        placeholder="Buscar producto por nombre o código..."
        aria-label="Buscar producto"
        value={value}
        onChange={(evento) => onChange(evento.target.value)}
        autoFocus
      />

      {value && (
        <button type="button" className="limpiar-busqueda" onClick={() => onChange('')} aria-label="Limpiar búsqueda">
          ×
        </button>
      )}
    </div>
  );
}
