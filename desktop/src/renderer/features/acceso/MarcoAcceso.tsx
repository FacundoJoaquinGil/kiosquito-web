/**
 * Marco de las pantallas sin sesión: panel de marca a la izquierda y contenido a la derecha.
 * En ventanas angostas el panel de marca se oculta.
 */
import type { ReactNode } from 'react';

import logo from '../../assets/logo.png';
import './acceso.css';

interface Props {
  comercio?: string | null;
  ancho?: 'normal' | 'amplio';
  children: ReactNode;
}

export default function MarcoAcceso({ comercio, ancho = 'normal', children }: Props) {
  return (
    <div className="acceso">
      <aside className="acceso__marca">
        <img className="acceso__logo" src={logo} alt="Kiosquito" />
        {comercio ? (
          <p className="acceso__comercio">{comercio}</p>
        ) : (
          <p className="acceso__lema">Ventas, stock y caja de tu comercio, sin depender de Internet.</p>
        )}
      </aside>
      <main className="acceso__contenido">
        <div className={`acceso__tarjeta acceso__tarjeta--${ancho}`}>{children}</div>
      </main>
    </div>
  );
}
