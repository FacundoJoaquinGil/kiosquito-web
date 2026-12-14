interface FiltrosCategoriasProps {
  categorias: readonly string[];
  categoriaActual: string;
  onCambiarCategoria: (categoria: string) => void;
}

/** Categorías tomadas de los productos cargados (no de una lista fija). */
export default function FiltrosCategorias({ categorias, categoriaActual, onCambiarCategoria }: FiltrosCategoriasProps) {
  return (
    <div className="ventas-categorias">
      {categorias.map((categoria) => (
        <button
          key={categoria}
          type="button"
          onClick={() => onCambiarCategoria(categoria)}
          className={categoriaActual === categoria ? 'categoria-btn activa' : 'categoria-btn'}
          aria-pressed={categoriaActual === categoria}
        >
          {categoria}
        </button>
      ))}
    </div>
  );
}
