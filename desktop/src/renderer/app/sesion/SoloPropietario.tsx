import type { ReactNode } from 'react';
import { Navigate } from 'react-router-dom';

import { esPropietario, useSesion } from './contexto';

/**
 * Guardia de ruta: un empleado que llegue a una pantalla del propietario vuelve a Ventas.
 * Es solo comodidad visual; aunque la pantalla se abriera, cada operación la rechaza el proceso principal.
 */
export default function SoloPropietario({ children }: { children: ReactNode }) {
  const { perfil } = useSesion();
  return esPropietario(perfil) ? children : <Navigate to="/ventas" replace />;
}
