import { formatearDinero } from '../../../../shared/dinero';
import '../../../styles/dashboardCard.css';
import type { MovimientoRegistro } from '../../../../shared/modelos';
import { horaCorta } from '../../../ui/texto';

const AVATAR = {
  VENTA: { clase: 'registro-id', contenido: '$' },
  INGRESO: { clase: 'registro-id registro-id-ingreso', contenido: '⬇' },
  EGRESO: { clase: 'registro-id registro-id-egreso', contenido: '⬆' },
} as const;

export default function MovimientoItem({ movimiento }: { movimiento: MovimientoRegistro }) {
  const avatar = AVATAR[movimiento.tipo];
  const egreso = movimiento.tipo === 'EGRESO';

  return (
    <div className="dashboard-list-item registro-item">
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
