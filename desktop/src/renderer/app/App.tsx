/**
 * Rutas de la aplicación.
 *
 * HashRouter: la interfaz se sirve desde app://kiosquito/index.html, sin servidor que
 * resuelva rutas; con el hash, cualquier ruta recarga el mismo index.html.
 * La pantalla de venta (la primera y la más usada) se carga junto con la app;
 * las demás se cargan recién cuando se abren, para acortar el inicio en discos mecánicos.
 * Las guardias de sesión y de rol se agregan en la etapa 2.
 */
import { Suspense, lazy } from 'react';
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';

import PaginaVenta from '../features/venta/PaginaVenta';
import Layout from './Layout';

const PaginaPanel = lazy(() => import('../features/panel/PaginaPanel'));
const PaginaStock = lazy(() => import('../features/productos/PaginaStock'));
const PaginaRegistro = lazy(() => import('../features/historial/PaginaRegistro'));
const PaginaAdministracion = lazy(() => import('../features/administracion/PaginaAdministracion'));
const PaginaDiagnostico = lazy(() => import('../features/diagnostico/PaginaDiagnostico'));

export default function App() {
  return (
    <HashRouter>
      <Suspense fallback={null}>
        <Routes>
          <Route element={<Layout />}>
            <Route index element={<Navigate to="/ventas" replace />} />
            <Route path="/panel-control" element={<PaginaPanel />} />
            <Route path="/ventas" element={<PaginaVenta />} />
            <Route path="/stock" element={<PaginaStock />} />
            <Route path="/registro" element={<PaginaRegistro />} />
            <Route path="/admin" element={<PaginaAdministracion />} />
            <Route path="/diagnostico" element={<PaginaDiagnostico />} />
            <Route path="*" element={<Navigate to="/ventas" replace />} />
          </Route>
        </Routes>
      </Suspense>
    </HashRouter>
  );
}
