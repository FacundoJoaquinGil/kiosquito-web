/**
 * Muestra el código de recuperación del propietario una sola vez.
 * Se puede imprimir (decisión 7) y hay que confirmar que se guardó antes de seguir:
 * el código no se guarda legible en ningún lado, así que después no se puede volver a ver.
 */
import { useId, useState } from 'react';

import flecha from '../../assets/iconos/flecha.svg';
import { Aviso } from '../../ui/Formulario';

interface Props {
  codigo: string;
  comercio: string;
  titulo: string;
  alContinuar: () => void;
}

export default function TarjetaCodigo({ codigo, comercio, titulo, alContinuar }: Props) {
  const idConfirmacion = useId();
  const [guardado, setGuardado] = useState(false);
  const fecha = new Date().toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric' });

  return (
    <div className="codigo">
      <header className="acceso__encabezado">
        <h1>{titulo}</h1>
        <p>
          Con este código podés volver a entrar como propietario si olvidás tu contraseña. Imprimilo o anotalo y
          guardalo lejos de la computadora.
        </p>
      </header>

      <section className="codigo__hoja" aria-label="Código de recuperación">
        <p className="codigo__titulo-impresion">Kiosquito · Código de recuperación del propietario</p>
        <p className="codigo__valor" data-prueba="codigo-recuperacion">
          {codigo}
        </p>
        <p className="codigo__detalle">
          {comercio} · generado el {fecha}
        </p>
        <p className="codigo__detalle codigo__solo-impresion">
          En la pantalla de ingreso, elegí «Propietario» y luego «¿Olvidaste la contraseña?». Cada código sirve una sola
          vez: al usarlo se genera uno nuevo.
        </p>
      </section>

      <Aviso tipo="info">Este código se muestra solo ahora. Si lo perdés, podés generar otro desde Ajustes.</Aviso>

      <div className="codigo__acciones">
        <button type="button" className="boton boton--secundario" onClick={() => window.print()}>
          Imprimir
        </button>
      </div>

      <label className="codigo__confirmacion" htmlFor={idConfirmacion}>
        <input
          id={idConfirmacion}
          type="checkbox"
          checked={guardado}
          onChange={(evento) => setGuardado(evento.target.checked)}
        />
        <span>Ya lo imprimí o lo anoté y lo guardé en un lugar seguro.</span>
      </label>

      <button type="button" className="boton boton--primario acceso__enviar" disabled={!guardado} onClick={alContinuar}>
        <span>Continuar</span>
        <img className="boton__flecha" src={flecha} alt="" />
      </button>
    </div>
  );
}
