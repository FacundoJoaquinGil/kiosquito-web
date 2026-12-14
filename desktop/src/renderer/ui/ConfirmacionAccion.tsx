import './ConfirmacionAccion.css';

interface ConfirmacionAccionProps {
  titulo: string;
  mensaje: string;
  textoCancelar: string;
  textoConfirmar: string;
  onCancelar: () => void;
  onConfirmar: () => void;
}

export default function ConfirmacionAccion({
  titulo,
  mensaje,
  textoCancelar,
  textoConfirmar,
  onCancelar,
  onConfirmar,
}: ConfirmacionAccionProps) {
  return (
    <div className="confirmacion-accion" role="alertdialog" aria-labelledby="confirmacion-titulo">
      <div className="confirmacion-icono" aria-hidden="true">
        !
      </div>

      <div className="confirmacion-contenido">
        <h3 id="confirmacion-titulo">{titulo}</h3>
        <p>{mensaje}</p>
      </div>

      <div className="confirmacion-acciones">
        <button type="button" className="confirmacion-btn-volver" onClick={onCancelar} autoFocus>
          {textoCancelar}
        </button>
        <button type="button" className="confirmacion-btn-confirmar" onClick={onConfirmar}>
          {textoConfirmar}
        </button>
      </div>
    </div>
  );
}
