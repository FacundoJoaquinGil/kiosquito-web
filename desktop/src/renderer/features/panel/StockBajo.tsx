import { NavLink } from 'react-router-dom';

import { formatearCantidad } from '../../../shared/dinero';
import type { Producto } from '../../../shared/modelos';
import { listarProductos } from '../../api/fuentes';
import { useDatos } from '../../api/useDatos';
import advertencia from '../../assets/iconos/adventencia.svg';
import mas from '../../assets/iconos/mas.svg';
import FilasEsqueleto from '../../ui/FilasEsqueleto';
import '../../styles/dashboardCard.css';
import { estaSinStock, productosAReponer } from '../productos/estadoStock';
import './StockBajo.css';

const VISIBLES = 6;

/** Proporción del stock respecto del mínimo, para la barra (0 a 100). */
function porcentaje(producto: Producto): number {
  const minimo = producto.stockMinimoMilesimas;
  if (!minimo || minimo <= 0) return 0;
  return Math.min(100, Math.round((producto.stockMilesimas / minimo) * 100));
}

export default function StockBajo() {
  const { datos: productos, cargando } = useDatos<Producto[]>(listarProductos, []);
  const aReponer = productosAReponer(productos);

  return (
    <div className="dashboard-card">
      <header className="dashboard-card-header">
        <div className="dashboard-card-title">
          <div className="stock-bajo-ql-header">
            <img src={advertencia} alt="" className="stock-bajo-ql-header-icon" />
            <div className="stock-bajo-ql-header-text">
              <h2>Stock bajo</h2>
              <p>Productos por reponer</p>
            </div>
          </div>
        </div>

        <div className="stock-bajo-ql-actions">
          <NavLink to="/stock" className="dashboard-card-action">
            <span>Ver todo</span>
            <img src={mas} alt="" />
          </NavLink>
          {!cargando && (
            <div className="stock-bajo-ql-cantidad">
              {aReponer.length} {aReponer.length === 1 ? 'Producto' : 'Productos'}
            </div>
          )}
        </div>
      </header>

      <ul className="dashboard-list" aria-busy={cargando}>
        {cargando && <FilasEsqueleto filas={4} enLista />}
        {!cargando && aReponer.length === 0 && (
          <li className="stock-bajo-ql-vacio">
            <p>No hay productos con stock bajo.</p>
          </li>
        )}
        {aReponer.slice(0, VISIBLES).map((producto) => {
          const critico = estaSinStock(producto) || porcentaje(producto) <= 40;
          return (
            <li key={producto.id} className="dashboard-list-item stock-bajo-ql-item">
              <div className="stock-bajo-ql-content">
                <span className="stock-bajo-ql-producto-nombre">{producto.nombre}</span>
                <div className="stock-bajo-ql-info">
                  <div className="stock-bajo-ql-barra">
                    <div
                      className="stock-bajo-ql-barra-progreso"
                      style={{
                        width: `${porcentaje(producto)}%`,
                        backgroundColor: critico ? 'var(--danger)' : 'var(--warning)',
                      }}
                    />
                  </div>
                  <span className="stock-bajo-ql-stock-texto">
                    {formatearCantidad(producto.stockMilesimas, producto.unidadVenta)}
                  </span>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
