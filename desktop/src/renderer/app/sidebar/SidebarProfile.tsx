/**
 * Perfil al pie de la barra lateral: comercio y rol de la sesión.
 * La sesión real llega en la etapa 2; hasta entonces se muestra "Sin sesión"
 * y el botón de cerrar sesión queda deshabilitado.
 */
import { useNavigate } from 'react-router-dom';

import { obtenerPerfil, type Perfil } from '../../api/fuentes';
import { useDatos } from '../../api/useDatos';
import engranaje from '../../assets/iconos/engranaje.svg';
import logout from '../../assets/iconos/logout.svg';
import usuario from '../../assets/iconos/user.svg';
import './SidebarProfile.css';

const NOMBRE_ROL = { OWNER: 'Propietario', EMPLOYEE: 'Empleado' } as const;

export default function SidebarProfile() {
  const navegar = useNavigate();
  const { datos: perfil } = useDatos<Perfil>(obtenerPerfil, { comercio: null, rol: null });

  return (
    <section className="sidebar-profile-container">
      <button type="button" className="settings-button" onClick={() => navegar('/diagnostico')}>
        <img src={engranaje} alt="" />
        <span>Ajustes</span>
      </button>

      <div className="profile-card">
        <div className="profile-image">
          <img src={usuario} alt="" />
        </div>

        <div className="profile-info">
          <span className="profile-name">{perfil.rol ? NOMBRE_ROL[perfil.rol] : 'Sin sesión'}</span>
          <p className="profile-store">{perfil.comercio ?? 'Kiosquito'}</p>
        </div>

        <button type="button" className="logout-button" aria-label="Cerrar sesión" disabled={perfil.rol === null}>
          <img src={logout} alt="" />
        </button>
      </div>
    </section>
  );
}
