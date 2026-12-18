import { useState } from 'react';
import { NavLink } from 'react-router-dom';

import { formatearDinero } from '../../../shared/dinero';
import type { ResumenVenta } from '../../../shared/modelos';
import { listarUltimasVentas } from '../../api/fuentes';
import { useDatos } from '../../api/useDatos';
import vertodo from '../../assets/iconos/vertodo.svg';
import '../../styles/dashboardCard.css';
import { horaCorta } from '../../ui/texto';
import FilasEsqueleto from '../../ui/FilasEsqueleto';
import ModalDetalleVenta from '../historial/componentes/ModalDetalleVenta';
import './UltimasVentas.css';

const CANTIDAD = 5;

export default function UltimasVentas() {
  const { datos: ventas, cargando } = useDatos<ResumenVenta[]>(() => listarUltimasVentas(CANTIDAD), []);
  const [detalle, setDetalle] = useState<number | null>(null);

  return (
    <div className="dashboard-card">
      <header className="dashboard-card-header">
        <div>
          <h2>Registro</h2>
          <p>Últimas ventas registradas</p>
        </div>
        <NavLink to="/registro" className="dashboard-card-action">
          <span>Ver todo</span>
          <img src={vertodo} alt="" />
        </NavLink>
      </header>

      <ul className="dashboard-list" aria-busy={cargando}>
        {cargando && <FilasEsqueleto filas={4} enLista />}
        {!cargando && ventas.length === 0 && (
          <li className="stock-bajo-ql-vacio">
            <p>Todavía no hay ventas registradas hoy.</p>
          </li>
        )}
        {ventas.map((venta) => (
          <li
            key={venta.id}
            className="dashboard-list-item registro-item registro-item--clic"
            tabIndex={0}
            onClick={() => setDetalle(venta.id)}
            onKeyDown={(e) => e.key === 'Enter' && setDetalle(venta.id)}
          >
            <div className="registro-id">{venta.numero}</div>
            <div className="registro-info">
              <span>{venta.detalle}</span>
              <p>
                Venta #{venta.numero} · {horaCorta(venta.fecha)}
              </p>
            </div>
            <div className="registro-total">{formatearDinero(venta.totalCentavos)}</div>
          </li>
        ))}
      </ul>
      {detalle !== null && <ModalDetalleVenta ventaId={detalle} alCerrar={() => setDetalle(null)} />}
    </div>
  );
}
