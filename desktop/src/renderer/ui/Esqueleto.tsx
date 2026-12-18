/**
 * Esqueletos de carga. Al abrir Kiosquito, la primera consulta de cada pantalla puede tardar
 * un momento en una PC modesta (etapa 11): en vez de un hueco en blanco se muestra la forma
 * de lo que viene. Son decorativos: los lectores de pantalla solo oyen "Cargando…".
 */
import type { CSSProperties } from 'react';

interface BloqueProps {
  ancho?: string;
  variante?: 'titulo' | 'cifra' | 'boton' | 'avatar';
}

export function Bloque({ ancho, variante }: BloqueProps) {
  const estilo: CSSProperties | undefined = ancho ? { width: ancho } : undefined;
  return <span className={variante ? `esqueleto esqueleto--${variante}` : 'esqueleto'} style={estilo} />;
}

/** Anchos que varían de una fila a otra, para que no parezca una grilla de rayas iguales. */
export const ANCHOS = ['72%', '58%', '84%', '64%', '76%', '52%'];

export function anchoDe(indice: number): string {
  return ANCHOS[indice % ANCHOS.length] as string;
}

/** Texto para lectores de pantalla mientras se ve un esqueleto. */
export function AvisoCargando() {
  return (
    <span className="visualmente-oculto" role="status">
      Cargando…
    </span>
  );
}
