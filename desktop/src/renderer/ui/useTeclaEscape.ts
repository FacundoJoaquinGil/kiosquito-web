import { useEffect } from 'react';

/** Ejecuta `alPresionar` cuando se aprieta Escape (para cerrar modales con el teclado). */
export function useTeclaEscape(alPresionar: () => void): void {
  useEffect(() => {
    const manejar = (evento: KeyboardEvent) => {
      if (evento.key === 'Escape') alPresionar();
    };
    document.addEventListener('keydown', manejar);
    return () => document.removeEventListener('keydown', manejar);
  }, [alPresionar]);
}
