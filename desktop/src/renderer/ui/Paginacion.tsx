import { obtenerPaginasVisibles } from './calculoPaginas';
import './Paginacion.css';

interface PaginacionProps {
  paginaActual: number;
  totalPaginas: number;
  onCambiarPagina: (pagina: number) => void;
}

export default function Paginacion({ paginaActual, totalPaginas, onCambiarPagina }: PaginacionProps) {
  if (totalPaginas <= 1) return null;

  return (
    <nav className="paginacion" aria-label="Paginación">
      <button type="button" disabled={paginaActual === 1} onClick={() => onCambiarPagina(paginaActual - 1)}>
        ← Anterior
      </button>

      {obtenerPaginasVisibles(paginaActual, totalPaginas).map((pagina, indice) =>
        pagina === '...' ? (
          <span key={`puntos-${indice}`} className="paginacion-puntos">
            ...
          </span>
        ) : (
          <button
            type="button"
            key={pagina}
            className={paginaActual === pagina ? 'activo' : ''}
            aria-current={paginaActual === pagina ? 'page' : undefined}
            onClick={() => onCambiarPagina(pagina)}
          >
            {pagina}
          </button>
        ),
      )}

      <button type="button" disabled={paginaActual === totalPaginas} onClick={() => onCambiarPagina(paginaActual + 1)}>
        Siguiente →
      </button>
    </nav>
  );
}
