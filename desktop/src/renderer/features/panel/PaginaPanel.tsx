/**
 * Panel de inicio: saludo, accesos rápidos según el rol, últimas ventas y stock bajo.
 * Todas las cifras salen de los servicios; las estadísticas están en Administración.
 */
import { NavLink } from 'react-router-dom';

import { useSesion } from '../../app/sesion/contexto';
import agregarProducto from '../../assets/iconos/agregar-producto.svg';
import flecha from '../../assets/iconos/flecha.svg';
import registrarVenta from '../../assets/iconos/registrar-venta.svg';
import AvisoActualizacion from '../actualizaciones/AvisoActualizacion';
import AvisoCopias from '../respaldos/AvisoCopias';
import StockBajo from './StockBajo';
import UltimasVentas from './UltimasVentas';
import './PanelControl.css';

const ACCIONES = {
  OWNER: [
    { ruta: '/ventas', icono: registrarVenta, titulo: 'Registrar venta', detalle: 'Cargá ventas del local' },
    { ruta: '/stock', icono: agregarProducto, titulo: 'Agregar producto', detalle: 'Sumá productos nuevos al local' },
  ],
  // El empleado no da de alta productos: su acceso a Stock es para ingresar mercadería.
  EMPLOYEE: [
    { ruta: '/ventas', icono: registrarVenta, titulo: 'Registrar venta', detalle: 'Cargá ventas del local' },
    { ruta: '/stock', icono: agregarProducto, titulo: 'Ingresar mercadería', detalle: 'Sumá al stock lo que llegó' },
  ],
} as const;

function fechaDeHoy(): string {
  const texto = new Date().toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' });
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

export default function PaginaPanel() {
  const { perfil } = useSesion();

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

      {perfil.rol === 'OWNER' && <AvisoActualizacion />}
      {perfil.rol === 'OWNER' && <AvisoCopias />}

      <section className="quick-actions">
        <h2 className="section-title">Acciones rápidas</h2>
        <ul className="quick-actions-list">
          {ACCIONES[perfil.rol ?? 'EMPLOYEE'].map((accion) => (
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
