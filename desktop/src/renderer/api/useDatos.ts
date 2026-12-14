import { useEffect, useState } from 'react';

/**
 * Carga datos asincrónicos una vez al montar el componente.
 * Ignora la respuesta si el componente ya se desmontó.
 */
export function useDatos<T>(cargar: () => Promise<T>, inicial: T): { datos: T; cargando: boolean } {
  const [estado, setEstado] = useState({ datos: inicial, cargando: true });

  useEffect(() => {
    let vigente = true;
    void cargar().then((datos) => {
      if (vigente) setEstado({ datos, cargando: false });
    });
    return () => {
      vigente = false;
    };
    // La función de carga se toma solo al montar.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return estado;
}
