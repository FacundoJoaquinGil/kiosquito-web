import '../estilos/stockBuscador.css';

interface StockBuscadorProps {
  busqueda: string;
  onBusquedaChange: (valor: string) => void;
}

export default function StockBuscador({ busqueda, onBusquedaChange }: StockBuscadorProps) {
  return (
    <div className="stock-buscador">
      <span className="stock-buscador-icono" aria-hidden="true">
        ⌕
      </span>
      <input
        type="text"
        value={busqueda}
        onChange={(evento) => onBusquedaChange(evento.target.value)}
        placeholder="Buscar por nombre, código o categoría..."
        aria-label="Buscar producto"
      />
    </div>
  );
}
