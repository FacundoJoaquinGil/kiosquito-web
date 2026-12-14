import type { MovimientoRegistro } from '../../../../shared/modelos';
import MovimientoItem from './MovimientoItem';
import '../estilos/registroComponents.css';

interface ListaMovimientosProps {
  cargando: boolean;
  sinMovimientos: boolean;
  movimientos: MovimientoRegistro[];
  busqueda: string;
  onLimpiarBusqueda: () => void;
}

export default function ListaMovimientos({ cargando, sinMovimientos, movimientos, busqueda, onLimpiarBusqueda }: ListaMovimientosProps) {
  if (cargando) return null;

  if (movimientos.length === 0) {
    return (
      <div className="lista-movimientos lista-vacia">
        <div className="lista-vacia-icono" aria-hidden="true">
          ⌕
        </div>
        {sinMovimientos ? (
          <>
            <h3>Todavía no hay movimientos hoy</h3>
            <p>Las ventas y los ingresos o egresos de caja del día aparecen acá.</p>
          </>
        ) : (
          <>
            <h3>No encontramos ese movimiento</h3>
            {busqueda ? (
              <p>
                No hay movimientos que coincidan con <strong>"{busqueda}"</strong>.
              </p>
            ) : (
              <p>No hay movimientos de este tipo.</p>
            )}
            {busqueda && (
              <button type="button" className="btn-limpiar-busqueda" onClick={onLimpiarBusqueda}>
                Limpiar búsqueda
              </button>
            )}
          </>
        )}
      </div>
    );
  }

  return (
    <div className="lista-movimientos">
      {movimientos.map((movimiento) => (
        <MovimientoItem key={movimiento.id} movimiento={movimiento} />
      ))}
    </div>
  );
}
