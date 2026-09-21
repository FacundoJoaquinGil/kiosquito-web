import "./IconoBusqueda.css";

interface IconoBusquedaProps {
  className?: string;
  size?: "small" | "normal";
}

const IconoBusqueda = ({
  className = "",
  size = "normal",
}: IconoBusquedaProps) => {
  return (
    <div
     className={`icono-busqueda icono-busqueda--${size} ${className}`.trim()}
    >
      <span>⌕</span>
    </div>
  );
};

export default IconoBusqueda;