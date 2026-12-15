import { formatearDinero } from '../../../../shared/dinero';
import '../../../styles/dashboardCard.css';
import type { MovimientoRegistro } from '../../../../shared/modelos';
import { horaCorta } from '../../../ui/texto';

const AVATAR = {
  VENTA: { clase: 'registro-id', contenido: '$' },
  INGRESO: { clase: 'registro-id registro-id-ingreso', contenido: '⬇' },
  EGRESO: { clase: 'registro-id registro-id-egreso', contenido: '⬆' },
  DEVOLUCION: { clase: 'registro-id registro-id-egreso', contenido: '↩' },
} as const;

interface Props {
  movimiento: MovimientoRegistro;
  /** Ventas, cancelaciones y devoluciones: abre el detalle de la venta. */
  onAbrir?: (() => void) | undefined;
}

export default function MovimientoItem({ movimiento, onAbrir }: Props) {
  const avatar = AVATAR[movimiento.tipo];
  const egreso = movimiento.tipo === 'EGRESO' || movimiento.tipo === 'DEVOLUCION';

  return (
    <div
      className={`dashboard-list-item registro-item${onAbrir ? ' registro-item--clic' : ''}`}
      {...(onAbrir ? { role: 'button', tabIndex: 0, onClick: onAbrir, onKeyDown: (e: { key: string }) => e.key === 'Enter' && onAbrir() } : {})}
    >
      <div className={avatar.clase} aria-hidden="true">
        {avatar.contenido}
      </div>
      <div className="registro-info">
        <span>{movimiento.descripcion}</span>
        <p>
          {movimiento.detalle} · {horaCorta(movimiento.fecha)} hs
        </p>
      </div>
      <div className={egreso ? 'registro-total negativo' : 'registro-total positivo'}>
        {egreso ? '-' : '+'} {formatearDinero(movimiento.importeCentavos)}
      </div>
    </div>
  );
}
