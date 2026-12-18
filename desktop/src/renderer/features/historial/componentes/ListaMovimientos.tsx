import { useState } from 'react';

import type { MovimientoRegistro } from '../../../../shared/modelos';
import FilasEsqueleto from '../../../ui/FilasEsqueleto';
import ModalDetalleVenta from './ModalDetalleVenta';
import MovimientoItem from './MovimientoItem';

/** Venta a la que pertenece una línea del registro ("venta-12", "devolucion-3-venta-12"), o null. */
function ventaDe(id: string): number | null {
  const encontrado = /^venta-(\d+)$/.exec(id) ?? /^devolucion-\d+-venta-(\d+)$/.exec(id);
  return encontrado ? Number(encontrado[1]) : null;
}
import '../estilos/registroComponents.css';

interface ListaMovimientosProps {
  cargando: boolean;
  sinMovimientos: boolean;
  movimientos: MovimientoRegistro[];
  busqueda: string;
  onLimpiarBusqueda: () => void;
  /** Tras cancelar o devolver desde el detalle, para volver a leer el registro. */
  onCambio?: () => void;
}

export default function ListaMovimientos({
  cargando,
  sinMovimientos,
  movimientos,
  busqueda,
  onLimpiarBusqueda,
  onCambio,
}: ListaMovimientosProps) {
  const [detalle, setDetalle] = useState<number | null>(null);
  if (cargando) return <FilasEsqueleto filas={6} />;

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
        <MovimientoItem
          key={movimiento.id}
          movimiento={movimiento}
          onAbrir={ventaDe(movimiento.id) === null ? undefined : () => setDetalle(ventaDe(movimiento.id))}
        />
      ))}
      {detalle !== null && (
        <ModalDetalleVenta ventaId={detalle} alCerrar={() => setDetalle(null)} {...(onCambio ? { alCambiar: onCambio } : {})} />
      )}
    </div>
  );
}
