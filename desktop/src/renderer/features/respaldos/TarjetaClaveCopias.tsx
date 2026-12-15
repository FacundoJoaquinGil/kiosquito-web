/**
 * Muestra la clave de recuperación de las copias una sola vez, para imprimirla o anotarla.
 * Es distinta del código de recuperación del propietario: esta abre las copias en cualquier PC.
 */
import { useState } from 'react';

import { Aviso, CasillaVerificacion } from '../../ui/Formulario';

interface Props {
  clave: string;
  comercio: string | null;
  alContinuar: () => void;
}

export default function TarjetaClaveCopias({ clave, comercio, alContinuar }: Props) {
  const [guardada, setGuardada] = useState(false);
  const fecha = new Date().toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric' });
  return (
    <div className="configuracion__formulario">
      <section className="codigo__hoja" aria-label="Clave de recuperación de las copias">
        <p className="codigo__titulo-impresion">Kiosquito · Clave de recuperación de las copias de seguridad</p>
        <p className="codigo__valor copias__clave" data-prueba="clave-copias">
          {clave}
        </p>
        <p className="codigo__detalle">
          {comercio ?? ''} · generada el {fecha}
        </p>
        <p className="codigo__detalle codigo__solo-impresion">
          Sirve para abrir las copias en esta u otra computadora si olvidás la contraseña de las copias. Para restaurar:
          Ajustes › Restaurar una copia, o «Restaurar una copia» al instalar Kiosquito.
        </p>
      </section>
      <Aviso tipo="info">
        Se muestra solo ahora. Si perdés la contraseña de las copias <strong>y</strong> esta clave, nadie puede abrir las
        copias, ni siquiera el soporte. Imprimila y guardala lejos de la computadora y del pendrive.
      </Aviso>
      <CasillaVerificacion
        etiqueta="Ya la imprimí o la anoté y la guardé en un lugar seguro"
        marcada={guardada}
        alCambiar={setGuardada}
      />
      <div className="configuracion__pie">
        <button type="button" className="boton boton--secundario" onClick={() => window.print()}>
          Imprimir
        </button>
        <button type="button" className="boton boton--primario" disabled={!guardada} onClick={alContinuar}>
          Continuar
        </button>
      </div>
    </div>
  );
}
