import lupa from '../../../assets/iconos/lupa.svg';
import '../estilos/BuscadorRegistro.css';

interface BuscadorRegistroProps {
  busqueda: string;
  onCambiar: (valor: string) => void;
}

export default function BuscadorRegistro({ busqueda, onCambiar }: BuscadorRegistroProps) {
  return (
    <div className="search-container">
      <span className="buscador-icono-registro">
        <img src={lupa} alt="" aria-hidden="true" />
      </span>
      <input
        type="text"
        placeholder="Buscar movimiento..."
        aria-label="Buscar movimiento"
        className="search-input"
        value={busqueda}
        onChange={(evento) => onCambiar(evento.target.value)}
      />
    </div>
  );
}
