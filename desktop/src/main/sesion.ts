/**
 * Sesión actual. Vive solo en memoria del proceso principal: la interfaz nunca
 * envía ni recibe un rol, por lo que no puede fabricarse un permiso.
 * El inicio de sesión real (módulo acceso) se implementa en la etapa 2.
 */
import type { Rol } from '../shared/contratos';

let rolActual: Rol | null = null;

export const sesion = {
  rol(): Rol | null {
    return rolActual;
  },
  iniciar(rol: Rol): void {
    rolActual = rol;
  },
  cerrar(): void {
    rolActual = null;
  },
};
