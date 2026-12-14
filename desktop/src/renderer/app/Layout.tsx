import { Suspense } from 'react';
import { Outlet } from 'react-router-dom';

import { DATOS_DEMO } from '../api/fuentes';
import Sidebar from './sidebar/Sidebar';
import './Layout.css';

export default function Layout() {
  return (
    <div className="flex">
      <Sidebar />
      <main className="content">
        {DATOS_DEMO && (
          <div className="aviso-demo" role="status">
            Compilación de demostración: productos de ejemplo cargados en esta base; ventas y caja son simuladas.
          </div>
        )}
        <Suspense fallback={null}>
          <Outlet />
        </Suspense>
      </main>
    </div>
  );
}
