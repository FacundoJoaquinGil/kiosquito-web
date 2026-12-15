import { createContext, useContext } from 'react';

import type { Perfil } from '../../../shared/contratos';
import type { EstadoLicencia } from '../../../shared/modelos';

export interface ContextoSesion {
  perfil: Perfil;
  /** Reemplaza el perfil con el que devolvió el proceso principal (ingreso, cierre, configuración). */
  establecer: (perfil: Perfil) => void;
  /** Vuelve a pedir el perfil al proceso principal. */
  recargar: () => Promise<void>;
  /** Estado de la licencia (prueba, activa o modo consulta). */
  licencia: EstadoLicencia;
  /** Reemplaza el estado de la licencia con el que devolvió el proceso principal. */
  establecerLicencia: (licencia: EstadoLicencia) => void;
}

export const Sesion = createContext<ContextoSesion | null>(null);

export function useSesion(): ContextoSesion {
  const contexto = useContext(Sesion);
  if (!contexto) throw new Error('useSesion debe usarse dentro de <ProveedorSesion>');
  return contexto;
}

export function esPropietario(perfil: Perfil): boolean {
  return perfil.rol === 'OWNER';
}
