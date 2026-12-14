import { NavLink } from 'react-router-dom';

import administracion from '../../assets/iconos/admin.svg';
import caja from '../../assets/iconos/caja.svg';
import carrito from '../../assets/iconos/carrito.svg';
import panelControl from '../../assets/iconos/panel-control.svg';
import registro from '../../assets/iconos/registro.svg';
import stock from '../../assets/iconos/stock.svg';
import { esPropietario, useSesion } from '../sesion/contexto';
import SidebarProfile from './SidebarProfile';
import './Sidebar.css';

const ENLACES = [
  { ruta: '/panel-control', icono: panelControl, titulo: 'Inicio', detalle: 'Panel de control' },
  { ruta: '/stock', icono: stock, titulo: 'Stock', detalle: 'Gestioná tus productos' },
  { ruta: '/ventas', icono: carrito, titulo: 'Ventas', detalle: 'Registrá una nueva venta' },
  { ruta: '/caja', icono: caja, titulo: 'Caja', detalle: 'Abrí, registrá y cerrá' },
  { ruta: '/registro', icono: registro, titulo: 'Registro', detalle: 'Mirá los movimientos del día' },
  { ruta: '/admin', icono: administracion, titulo: 'Administración', detalle: 'Gestioná tu negocio', soloPropietario: true },
] as const;

export default function Sidebar() {
  const { perfil } = useSesion();
  const enlaces = ENLACES.filter((enlace) => !('soloPropietario' in enlace) || esPropietario(perfil));
  return (
    <nav className="sidebar" aria-label="Menú principal">
      <div className="sidebar-body">
        <p className="menu-sidebar">MENÚ</p>
        <ul>
          {enlaces.map((enlace) => (
            <li key={enlace.ruta}>
              <NavLink to={enlace.ruta} className="sidebar-link">
                <img src={enlace.icono} alt="" />
                <div className="link-cont">
                  <span>{enlace.titulo}</span>
                  <p className="li-p">{enlace.detalle}</p>
                </div>
              </NavLink>
            </li>
          ))}
        </ul>
      </div>
      <SidebarProfile />
    </nav>
  );
}
