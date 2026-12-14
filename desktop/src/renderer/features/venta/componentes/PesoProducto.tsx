/**
 * Peso de un producto por kilo: el único paso extra al vender sueltos.
 * Se escribe en gramos y Enter (por ejemplo 250).
 */
import { useState, type FormEvent } from 'react';

import { calcularImporte, formatearCantidad, formatearDinero } from '../../../../shared/dinero';
import type { Producto } from '../../../../shared/modelos';
import { Campo } from '../../../ui/Formulario';
import Modal from '../../../ui/Modal';

interface Props {
  producto: Producto;
  /** Lo que queda para agregar, descontando lo que ya está en el carrito. */
  disponibleMilesimas: number;
  alAgregar: (gramos: number) => void;
  alCancelar: () => void;
}

export default function PesoProducto({ producto, disponibleMilesimas, alAgregar, alCancelar }: Props) {
  const [texto, setTexto] = useState('');
  const [error, setError] = useState<string>();
  const gramos = /^\d{1,7}$/.test(texto.trim()) ? Number(texto.trim()) : null;

  function agregar(evento: FormEvent) {
    evento.preventDefault();
    if (gramos === null || gramos <= 0) {
      setError('Escribí el peso en gramos, sin coma (250 = un cuarto kilo).');
      return;
    }
    if (gramos > disponibleMilesimas) {
      setError(`Quedan ${formatearCantidad(Math.max(disponibleMilesimas, 0), 'KG')} disponibles.`);
      return;
    }
    alAgregar(gramos);
  }

  return (
    <Modal
      etiqueta="Producto por kilo"
      titulo={producto.nombre}
      alCerrar={alCancelar}
      pie={
        <>
          <button type="button" className="boton boton--secundario" onClick={alCancelar}>
            Cancelar
          </button>
          <button type="submit" form="formulario-peso" className="boton boton--primario">
            Agregar
          </button>
        </>
      }
    >
      <form id="formulario-peso" onSubmit={agregar} noValidate>
        <Campo
          etiqueta="Peso en gramos"
          obligatorio
          autoFocus
          inputMode="numeric"
          valor={texto}
          alCambiar={(v) => {
            setTexto(v);
            setError(undefined);
          }}
          error={error}
          ayuda={
            gramos && gramos > 0
              ? `${formatearCantidad(gramos, 'KG')} × ${formatearDinero(producto.precioCentavos)}/kg = ${formatearDinero(calcularImporte(producto.precioCentavos, gramos))}`
              : `${formatearDinero(producto.precioCentavos)} el kilo · hay ${formatearCantidad(producto.stockMilesimas, 'KG')}`
          }
          placeholder="250"
        />
      </form>
    </Modal>
  );
}
