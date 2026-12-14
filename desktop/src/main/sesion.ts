/**
 * Sesión actual. Vive solo en memoria del proceso principal: la interfaz nunca envía
 * un rol, solo una contraseña; el rol lo fija el servicio de acceso al verificarla.
 * Así un permiso no puede fabricarse desde la ventana. Al cerrar la app, la sesión se pierde.
 * No hay bloqueo por inactividad (decisión del brief).
 */
import type { Rol } from '../shared/contratos';

export class Sesion {
  private rolActual: Rol | null = null;

  rol(): Rol | null {
    return this.rolActual;
  }

  iniciar(rol: Rol): void {
    this.rolActual = rol;
  }

  cerrar(): void {
    this.rolActual = null;
  }
}
