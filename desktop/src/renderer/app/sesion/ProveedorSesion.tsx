/**
 * Puerta de entrada de la interfaz. Según el perfil que informa el proceso principal muestra:
 *   - el asistente inicial, si el equipo no está configurado;
 *   - la pantalla de ingreso, si no hay sesión;
 *   - la aplicación, si hay sesión.
 * La interfaz solo refleja el estado: los permisos se controlan en el proceso principal.
 */
import { Suspense, lazy, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';

import type { Perfil } from '../../../shared/contratos';
import { llamar, mensajeDeError } from '../../api/llamar';
import { Sesion, type ContextoSesion } from './contexto';

const AsistenteInicial = lazy(() => import('../../features/acceso/AsistenteInicial'));
const PantallaIngreso = lazy(() => import('../../features/acceso/PantallaIngreso'));

type Estado = { tipo: 'cargando' } | { tipo: 'error'; mensaje: string } | { tipo: 'listo'; perfil: Perfil };

export default function ProveedorSesion({ children }: { children: ReactNode }) {
  const [estado, setEstado] = useState<Estado>({ tipo: 'cargando' });

  const establecer = useCallback((perfil: Perfil) => setEstado({ tipo: 'listo', perfil }), []);

  const recargar = useCallback(
    () =>
      llamar(window.kiosquito.acceso.perfil()).then(establecer, (error: unknown) =>
        setEstado({ tipo: 'error', mensaje: mensajeDeError(error) }),
      ),
    [establecer],
  );

  useEffect(() => {
    void recargar();
  }, [recargar]);

  const contexto = useMemo<ContextoSesion | null>(
    () => (estado.tipo === 'listo' ? { perfil: estado.perfil, establecer, recargar } : null),
    [estado, establecer, recargar],
  );

  if (estado.tipo === 'cargando') return null;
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

  const { perfil } = contexto;
  return (
    <Sesion.Provider value={contexto}>
      {!perfil.configurado ? (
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
