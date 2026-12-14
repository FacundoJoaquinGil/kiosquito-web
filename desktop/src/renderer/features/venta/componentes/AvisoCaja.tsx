/**
 * Toda venta exige una caja abierta (decisión 6). Si está cerrada, la pantalla de venta
 * lo avisa y permite abrirla en un paso, sin salir de la venta.
 */
import { useState } from 'react';

import Modal from '../../../ui/Modal';
import FormularioApertura from '../../caja/componentes/FormularioApertura';
import '../../caja/caja.css';

export default function AvisoCaja({ alAbrir, alCerrarModal }: { alAbrir: () => void; alCerrarModal: () => void }) {
  const [abriendo, setAbriendo] = useState(false);

  function cerrar() {
    setAbriendo(false);
    alCerrarModal();
  }

  return (
    <>
      <div className="aviso-caja" role="status">
        <span>
          <strong>La caja está cerrada.</strong> Abrila para poder cobrar.
        </span>
        <button type="button" className="boton boton--primario boton--chico" onClick={() => setAbriendo(true)}>
          Abrir caja
        </button>
      </div>
      {abriendo && (
        <Modal etiqueta="Caja" titulo="Abrir caja" alCerrar={cerrar}>
          <FormularioApertura
            alCancelar={cerrar}
            alAbrir={() => {
              alAbrir();
              cerrar();
            }}
          />
        </Modal>
      )}
    </>
  );
}
