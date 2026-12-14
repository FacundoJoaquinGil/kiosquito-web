/**
 * Panel de inicio: saludo, accesos rápidos, últimas ventas y stock bajo.
 * El nombre del comercio y el rol llegan con la sesión (etapa 2).
 */
import { NavLink } from 'react-router-dom';

import { obtenerPerfil, type Perfil } from '../../api/fuentes';
import { useDatos } from '../../api/useDatos';
import agregarProducto from '../../assets/iconos/agregar-producto.svg';
import flecha from '../../assets/iconos/flecha.svg';
import registrarVenta from '../../assets/iconos/registrar-venta.svg';
import StockBajo from './StockBajo';
import UltimasVentas from './UltimasVentas';
import './PanelControl.css';

const ACCIONES = [
  { ruta: '/ventas', icono: registrarVenta, titulo: 'Registrar venta', detalle: 'Cargá ventas del local' },
  { ruta: '/stock', icono: agregarProducto, titulo: 'Agregar producto', detalle: 'Sumá productos nuevos al local' },
] as const;

function fechaDeHoy(): string {
  const texto = new Date().toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' });
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

export default function PaginaPanel() {
  const { datos: perfil } = useDatos<Perfil>(obtenerPerfil, { comercio: null, rol: null });

  return (
    <main className="panel-control">
      <section className="welcome-section">
        <h1 className="welcome-title">¡Hola! 👋🏼</h1>
        <h2 className="welcome-subtitle">
          {perfil.comercio ? (
            <>
              Panel de tu comercio <span className="kiosco-name">"{perfil.comercio}"</span>
            </>
          ) : (
            'Panel de control'
          )}
        </h2>
        <p className="welcome-date">{fechaDeHoy()}</p>
      </section>

      <section className="quick-actions">
        <h2 className="section-title">Acciones rápidas</h2>
        <ul className="quick-actions-list">
          {ACCIONES.map((accion) => (
            <li key={accion.ruta}>
              <NavLink to={accion.ruta} className="quick-action-card">
                <img src={accion.icono} alt="" className="quick-action-icon" />
                <div className="quick-action-content">
                  <header className="quick-action-header">
                    <span className="quick-action-title">{accion.titulo}</span>
                    <img src={flecha} alt="" className="quick-action-arrow" />
                  </header>
                  <p className="quick-action-description">{accion.detalle}</p>
                </div>
              </NavLink>
            </li>
          ))}
        </ul>
      </section>

      <div className="ql-body">
        <UltimasVentas />
        <StockBajo />
      </div>
    </main>
  );
}
