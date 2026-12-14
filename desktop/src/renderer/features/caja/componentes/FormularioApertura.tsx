/**
 * Apertura de caja: con cuánto efectivo empieza. Se usa en la pantalla de Caja y,
 * en un paso, desde la pantalla de venta cuando la caja está cerrada.
 */
import { useState, type FormEvent } from 'react';

import { parsearImporte } from '../../../../shared/dinero';
import type { SesionCaja } from '../../../../shared/modelos';
import { llamar, mensajeDeError } from '../../../api/llamar';
import { Aviso, Campo } from '../../../ui/Formulario';

interface Props {
  alAbrir: (sesion: SesionCaja) => void;
  alCancelar?: () => void;
}

export default function FormularioApertura({ alAbrir, alCancelar }: Props) {
  const [monto, setMonto] = useState('');
  const [nota, setNota] = useState('');
  const [errorMonto, setErrorMonto] = useState<string>();
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  async function abrir(evento: FormEvent) {
    evento.preventDefault();
    const centavos = parsearImporte(monto);
    if (centavos === null) {
      setErrorMonto('Escribí cuánto efectivo hay en la caja (puede ser 0).');
      return;
    }
    setEnviando(true);
    setError(null);
    try {
      alAbrir(await llamar(window.kiosquito.caja.abrir({ montoInicialCentavos: centavos, nota })));
    } catch (problema) {
      setError(mensajeDeError(problema));
    } finally {
      setEnviando(false);
    }
  }

  return (
    <form className="caja-form" onSubmit={(e) => void abrir(e)} noValidate aria-label="Abrir caja">
      <div className="modal__grilla">
        <Campo
          etiqueta="Efectivo al abrir ($)"
          obligatorio
          autoFocus
          inputMode="decimal"
          valor={monto}
          alCambiar={(v) => {
            setMonto(v);
            setErrorMonto(undefined);
          }}
          error={errorMonto}
          ayuda="Contá el cambio con el que empezás."
          placeholder="20000"
        />
        <Campo etiqueta="Nota" maxLength={150} valor={nota} alCambiar={setNota} placeholder="Turno mañana" />
      </div>
      {error && <Aviso tipo="error">{error}</Aviso>}
      <div className="caja-form__botones">
        {alCancelar && (
          <button type="button" className="boton boton--secundario" onClick={alCancelar} disabled={enviando}>
            Cancelar
          </button>
        )}
        <button type="submit" className="boton boton--primario" disabled={enviando}>
          {enviando ? 'Abriendo…' : 'Abrir caja'}
        </button>
      </div>
    </form>
  );
}
