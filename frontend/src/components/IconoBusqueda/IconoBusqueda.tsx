import "./IconoBusqueda.css";


interface IconoBusquedaProps {
  className?: string;
}

const IconoBusqueda = ({
  className = "",
}: IconoBusquedaProps) => {
  return (
    <div
      className={`icono-busqueda ${className}`}
    >
      <span>⌕</span>
    </div>
  );
};

export default IconoBusqueda;