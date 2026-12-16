import { useEffect, useRef, useState } from 'react';

/**
 * Muestra una lista larga de a tandas: al principio `tanda` elementos y otra tanda cada vez que el
 * final de la lista entra en pantalla. Con 10.000 productos, dibujar todas las tarjetas juntas
 * ocupaba más de 1 GB en la ventana y trababa la búsqueda en una PC de 4 GB (medido en la etapa 11).
 * Cuando cambia la lista (otra búsqueda u otra categoría) vuelve a la primera tanda.
 */
export function useDeAPoco<T>(lista: T[], tanda: number) {
  const [estado, setEstado] = useState({ lista, cantidad: tanda });
  const centinela = useRef<HTMLDivElement>(null);
  // Lista nueva → primera tanda. Se ajusta durante el render (sin efecto) para no dibujar de más.
  const cantidad = estado.lista === lista ? estado.cantidad : tanda;
  if (estado.lista !== lista) setEstado({ lista, cantidad: tanda });
  const hayMas = cantidad < lista.length;

  useEffect(() => {
    const elemento = centinela.current;
    if (!hayMas || !elemento || typeof IntersectionObserver === 'undefined') return;
    const observador = new IntersectionObserver(
      (entradas) => {
        if (entradas.some((entrada) => entrada.isIntersecting)) {
          setEstado((actual) => (actual.lista === lista ? { lista, cantidad: actual.cantidad + tanda } : actual));
        }
      },
      { rootMargin: '400px 0px' },
    );
    observador.observe(elemento);
    return () => observador.disconnect();
  }, [hayMas, lista, tanda, cantidad]);

  return {
    visibles: hayMas ? lista.slice(0, cantidad) : lista,
    hayMas,
    restantes: lista.length - cantidad,
    centinela,
    mostrarMas: () => setEstado({ lista, cantidad: cantidad + tanda }),
  };
}
