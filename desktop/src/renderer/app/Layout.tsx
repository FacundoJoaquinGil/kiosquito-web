import { Suspense } from 'react';
import { Outlet } from 'react-router-dom';

import { DATOS_DEMO } from '../api/fuentes';
import AvisoLicencia from '../features/licencia/AvisoLicencia';
import AvisoDisco from '../features/respaldos/AvisoDisco';
import Sidebar from './sidebar/Sidebar';
import './Layout.css';

export default function Layout() {
  return (
    <div className="flex">
      <Sidebar />
      <main className="content">
        {DATOS_DEMO && (
          <div className="aviso-demo" role="status">
            Compilación de demostración: se cargaron datos de ejemplo en esta base, usando la propia app.
          </div>
        )}
        <AvisoLicencia />
        <AvisoDisco />
        <Suspense fallback={null}>
          <Outlet />
        </Suspense>
      </main>
    </div>
  );
}
