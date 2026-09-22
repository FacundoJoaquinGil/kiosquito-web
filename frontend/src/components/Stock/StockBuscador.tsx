import "./Estilos/stockBuscador.css";

interface StockBuscadorProps {
  busqueda: string;
  onBusquedaChange: (valor: string) => void;
}

const StockBuscador = ({
  busqueda,
  onBusquedaChange,
}: StockBuscadorProps) => {
  return (
    <div className="stock-buscador">

      <span className="stock-buscador-icono">
        ⌕
      </span>

      <input
        type="text"
        value={busqueda}
        onChange={(event) =>
          onBusquedaChange(event.target.value)
        }
        placeholder="Buscar por nombre, código o marca..."
      />

    </div>
  );
};

export default StockBuscador;