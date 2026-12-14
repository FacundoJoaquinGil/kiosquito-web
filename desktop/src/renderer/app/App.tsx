/**
 * Rutas de la aplicación.
 *
 * HashRouter: la interfaz se sirve desde app://kiosquito/index.html, sin servidor que
 * resuelva rutas; con el hash, cualquier ruta recarga el mismo index.html.
 * La pantalla de venta (la primera y la más usada) se carga junto con la app;
 * las demás se cargan recién cuando se abren, para acortar el inicio en discos mecánicos.
 * ProveedorSesion decide si se ve el asistente, el ingreso o estas rutas.
 */
import { Suspense, lazy } from 'react';
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';

import PaginaVenta from '../features/venta/PaginaVenta';
import Layout from './Layout';
import ProveedorSesion from './sesion/ProveedorSesion';
import SoloPropietario from './sesion/SoloPropietario';

const PaginaPanel = lazy(() => import('../features/panel/PaginaPanel'));
const PaginaStock = lazy(() => import('../features/productos/PaginaStock'));
const PaginaRegistro = lazy(() => import('../features/historial/PaginaRegistro'));
const PaginaCaja = lazy(() => import('../features/caja/PaginaCaja'));
const PaginaAdministracion = lazy(() => import('../features/administracion/PaginaAdministracion'));
const PaginaConfiguracion = lazy(() => import('../features/configuracion/PaginaConfiguracion'));
const PaginaDiagnostico = lazy(() => import('../features/diagnostico/PaginaDiagnostico'));

export default function App() {
  return (
    <HashRouter>
      <ProveedorSesion>
        <Suspense fallback={null}>
          <Routes>
            <Route element={<Layout />}>
              <Route index element={<Navigate to="/ventas" replace />} />
              <Route path="/panel-control" element={<PaginaPanel />} />
              <Route path="/ventas" element={<PaginaVenta />} />
              <Route path="/stock" element={<PaginaStock />} />
              <Route path="/caja" element={<PaginaCaja />} />
              <Route path="/registro" element={<PaginaRegistro />} />
              <Route
                path="/admin"
                element={
                  <SoloPropietario>
                    <PaginaAdministracion />
                  </SoloPropietario>
                }
              />
              <Route
                path="/configuracion"
                element={
                  <SoloPropietario>
                    <PaginaConfiguracion />
                  </SoloPropietario>
                }
              />
              <Route
                path="/diagnostico"
                element={
                  <SoloPropietario>
                    <PaginaDiagnostico />
                  </SoloPropietario>
                }
              />
              <Route path="*" element={<Navigate to="/ventas" replace />} />
            </Route>
          </Routes>
        </Suspense>
      </ProveedorSesion>
    </HashRouter>
  );
}
