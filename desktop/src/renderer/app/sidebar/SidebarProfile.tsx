/**
 * Perfil al pie de la barra lateral: quién está usando la caja y en qué comercio.
 * Ajustes solo aparece para el propietario; cerrar sesión vuelve a la pantalla de ingreso.
 */
import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

import { llamar } from '../../api/llamar';
import engranaje from '../../assets/iconos/engranaje.svg';
import logout from '../../assets/iconos/logout.svg';
import usuario from '../../assets/iconos/user.svg';
import { esPropietario, useSesion } from '../sesion/contexto';
import './SidebarProfile.css';

export default function SidebarProfile() {
  const navegar = useNavigate();
  const { pathname } = useLocation();
  const enAjustes = pathname.startsWith('/configuracion') || pathname.startsWith('/diagnostico');
  const { perfil, establecer, recargar } = useSesion();
  const [saliendo, setSaliendo] = useState(false);

  async function cerrarSesion() {
    setSaliendo(true);
    try {
      establecer(await llamar(window.kiosquito.acceso.cerrarSesion()));
      navegar('/ventas', { replace: true });
    } catch {
      await recargar();
    } finally {
      setSaliendo(false);
    }
  }

  return (
    <section className="sidebar-profile-container">
      {esPropietario(perfil) && (
        <button
          type="button"
          className={`settings-button${enAjustes ? ' settings-button--activo' : ''}`}
          aria-current={enAjustes ? 'page' : undefined}
          onClick={() => navegar('/configuracion')}
        >
          <img src={engranaje} alt="" />
          <span>Ajustes</span>
        </button>
      )}

      <div className="profile-card">
        <div className="profile-image">
          <img src={usuario} alt="" />
        </div>

        <div className="profile-info">
          <span className="profile-name" title={perfil.nombre ?? undefined}>
            {perfil.nombre ?? 'Sin sesión'}
          </span>
          <p className="profile-store" title={perfil.comercio ?? undefined}>
            {perfil.comercio ?? 'Kiosquito'}
          </p>
        </div>

        <button
          type="button"
          className="logout-button"
          aria-label="Cerrar sesión"
          title="Cerrar sesión"
          disabled={saliendo}
          onClick={() => void cerrarSesion()}
        >
          <img src={logout} alt="" />
        </button>
      </div>
    </section>
  );
}
