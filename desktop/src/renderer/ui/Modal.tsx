/**
 * Ventana modal común: título, contenido con desplazamiento y pie de botones.
 * Se cierra con Escape o con la cruz; un clic afuera no la cierra, para no perder
 * lo escrito en un formulario.
 */
import { useId, type ReactNode } from 'react';

import { useTeclaEscape } from './useTeclaEscape';
import './modal.css';

interface Props {
  etiqueta?: string;
  titulo: string;
  ancho?: 'normal' | 'amplio';
  alCerrar: () => void;
  pie?: ReactNode;
  children: ReactNode;
}

export default function Modal({ etiqueta, titulo, ancho = 'normal', alCerrar, pie, children }: Props) {
  const id = useId();
  useTeclaEscape(alCerrar);
  return (
    <div className="modal">
      <div className={`modal__ventana modal__ventana--${ancho}`} role="dialog" aria-modal="true" aria-labelledby={id}>
        <header className="modal__encabezado">
          <div className="modal__titulos">
            {etiqueta && <span className="modal__etiqueta">{etiqueta}</span>}
            <h2 id={id}>{titulo}</h2>
          </div>
          <button type="button" className="modal__cerrar" onClick={alCerrar} aria-label="Cerrar">
            ×
          </button>
        </header>
        <div className="modal__cuerpo">{children}</div>
        {pie && <footer className="modal__pie">{pie}</footer>}
      </div>
    </div>
  );
}
