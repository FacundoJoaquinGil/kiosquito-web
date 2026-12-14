import { useCallback, useEffect, useState } from 'react';

/**
 * Carga datos asincrónicos al montar el componente y cada vez que se pide `recargar`.
 * Ignora respuestas que llegan tarde (componente desmontado o recarga más nueva).
 * Si la carga falla, conserva los datos anteriores y expone el error.
 */
export function useDatos<T>(
  cargar: () => Promise<T>,
  inicial: T,
): { datos: T; cargando: boolean; error: unknown; recargar: () => void } {
  const [estado, setEstado] = useState<{ datos: T; cargando: boolean; error: unknown }>({
    datos: inicial,
    cargando: true,
    error: null,
  });
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let vigente = true;
    cargar().then(
      (datos) => {
        if (vigente) setEstado({ datos, cargando: false, error: null });
      },
      (error: unknown) => {
        if (vigente) setEstado((anterior) => ({ ...anterior, cargando: false, error }));
      },
    );
    return () => {
      vigente = false;
    };
    // La función de carga se toma al montar; `version` dispara las recargas.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version]);

  const recargar = useCallback(() => setVersion((v) => v + 1), []);
  return { ...estado, recargar };
}
