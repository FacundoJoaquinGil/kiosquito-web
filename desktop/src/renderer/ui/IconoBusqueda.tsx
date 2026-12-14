import './IconoBusqueda.css';

interface IconoBusquedaProps {
  size?: 'small' | 'normal';
}

export default function IconoBusqueda({ size = 'normal' }: IconoBusquedaProps) {
  return (
    <div className={`icono-busqueda icono-busqueda--${size}`} aria-hidden="true">
      <span>⌕</span>
    </div>
  );
}
