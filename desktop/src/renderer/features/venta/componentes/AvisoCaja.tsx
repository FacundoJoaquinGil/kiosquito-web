/**
 * Toda venta exige una caja abierta (decisión 6). Si está cerrada, la pantalla de venta
 * lo avisa y permite abrirla en un paso, sin salir de la venta.
 */
import { useState } from 'react';

import type { SesionCaja } from '../../../../shared/modelos';
import { llamar } from '../../../api/llamar';
import { useDatos } from '../../../api/useDatos';
import Modal from '../../../ui/Modal';
import FormularioApertura from '../../caja/componentes/FormularioApertura';
import '../../caja/caja.css';

const consultarEstado = () => llamar(window.kiosquito.caja.estado());

export default function AvisoCaja() {
  const estado = useDatos<{ sesion: SesionCaja | null }>(consultarEstado, { sesion: null });
  const [abriendo, setAbriendo] = useState(false);

  if (estado.cargando || estado.error !== null || estado.datos.sesion !== null) return null;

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
        <Modal etiqueta="Caja" titulo="Abrir caja" alCerrar={() => setAbriendo(false)}>
          <FormularioApertura
            alCancelar={() => setAbriendo(false)}
            alAbrir={() => {
              setAbriendo(false);
              estado.recargar();
            }}
          />
        </Modal>
      )}
    </>
  );
}
