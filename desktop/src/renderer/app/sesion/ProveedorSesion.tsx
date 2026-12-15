/**
 * Puerta de entrada de la interfaz. Según el perfil que informa el proceso principal muestra:
 *   - la activación o la prueba gratis, si el equipo no está configurado y no tiene licencia;
 *   - el asistente inicial, si el equipo no está configurado;
 *   - la pantalla de ingreso, si no hay sesión;
 *   - la aplicación, si hay sesión.
 * La interfaz solo refleja el estado: los permisos se controlan en el proceso principal.
 */
import { Suspense, lazy, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';

import type { Perfil } from '../../../shared/contratos';
import type { EstadoLicencia } from '../../../shared/modelos';
import { llamar, mensajeDeError } from '../../api/llamar';
import { Sesion, type ContextoSesion } from './contexto';

const AsistenteInicial = lazy(() => import('../../features/acceso/AsistenteInicial'));
const PantallaIngreso = lazy(() => import('../../features/acceso/PantallaIngreso'));
const PantallaActivacion = lazy(() => import('../../features/licencia/PantallaActivacion'));

type Estado =
  | { tipo: 'cargando' }
  | { tipo: 'error'; mensaje: string }
  | { tipo: 'listo'; perfil: Perfil; licencia: EstadoLicencia };

/** La prueba puede vencer con la app abierta: el aviso se actualiza cada 10 minutos. */
const CADA_MS = 10 * 60_000;

export default function ProveedorSesion({ children }: { children: ReactNode }) {
  const [estado, setEstado] = useState<Estado>({ tipo: 'cargando' });

  const establecer = useCallback(
    (perfil: Perfil) => setEstado((actual) => (actual.tipo === 'listo' ? { ...actual, perfil } : actual)),
    [],
  );
  const establecerLicencia = useCallback(
    (licencia: EstadoLicencia) => setEstado((actual) => (actual.tipo === 'listo' ? { ...actual, licencia } : actual)),
    [],
  );

  const recargar = useCallback(
    () =>
      Promise.all([llamar(window.kiosquito.acceso.perfil()), llamar(window.kiosquito.licencia.estado())]).then(
        ([perfil, licencia]) => setEstado({ tipo: 'listo', perfil, licencia }),
        (error: unknown) => setEstado({ tipo: 'error', mensaje: mensajeDeError(error) }),
      ),
    [],
  );

  useEffect(() => {
    void recargar();
    const intervalo = window.setInterval(() => {
      window.kiosquito.licencia.estado().then(
        (resultado) => {
          if (resultado.ok) establecerLicencia(resultado.datos);
        },
        () => undefined,
      );
    }, CADA_MS);
    return () => window.clearInterval(intervalo);
  }, [recargar, establecerLicencia]);

  const contexto = useMemo<ContextoSesion | null>(
    () =>
      estado.tipo === 'listo'
        ? { perfil: estado.perfil, establecer, recargar, licencia: estado.licencia, establecerLicencia }
        : null,
    [estado, establecer, recargar, establecerLicencia],
  );

  if (estado.tipo === 'cargando') {
    return (
      <div className="sesion-cargando" role="status">
        Verificando la licencia…
      </div>
    );
  }
  if (estado.tipo === 'error' || contexto === null) {
    return (
      <div className="sesion-error" role="alert">
        <p>{estado.tipo === 'error' ? estado.mensaje : 'No se pudo cargar la sesión.'}</p>
        <button type="button" onClick={() => void recargar()}>
          Reintentar
        </button>
      </div>
    );
  }

  const { perfil, licencia } = contexto;
  return (
    <Sesion.Provider value={contexto}>
      {!perfil.configurado && !licencia.puedeOperar ? (
        <Suspense fallback={null}>
          <PantallaActivacion />
        </Suspense>
      ) : !perfil.configurado ? (
        <Suspense fallback={null}>
          <AsistenteInicial />
        </Suspense>
      ) : perfil.rol === null ? (
        <Suspense fallback={null}>
          <PantallaIngreso />
        </Suspense>
      ) : (
        children
      )}
    </Sesion.Provider>
  );
}
