/**
 * Cierre de caja con arqueo: se cuenta el efectivo y se compara con el esperado.
 * Al confirmar, la sesión queda cerrada y ya no se puede modificar.
 */
import { useState, type FormEvent } from 'react';

import { formatearDinero, parsearImporte } from '../../../../shared/dinero';
import type { SesionCaja } from '../../../../shared/modelos';
import { llamar, mensajeDeError } from '../../../api/llamar';
import { Aviso, Campo } from '../../../ui/Formulario';
import Modal from '../../../ui/Modal';
import ResumenSesion, { textoDiferencia } from './ResumenSesion';

interface Props {
  sesion: SesionCaja;
  alCerrar: () => void;
  alTerminar: () => void;
}

export default function ModalCierre({ sesion, alCerrar, alTerminar }: Props) {
  const [contado, setContado] = useState('');
  const [nota, setNota] = useState('');
  const [errorContado, setErrorContado] = useState<string>();
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [cerrada, setCerrada] = useState<SesionCaja | null>(null);
  const centavos = parsearImporte(contado);
  const diferencia = centavos === null ? null : centavos - sesion.esperadoCentavos;

  async function confirmar(evento: FormEvent) {
    evento.preventDefault();
    if (centavos === null) {
      setErrorContado('Escribí cuánto efectivo contaste (puede ser 0).');
      return;
    }
    setEnviando(true);
    setError(null);
    try {
      setCerrada(await llamar(window.kiosquito.caja.cerrar({ contadoCentavos: centavos, nota })));
    } catch (problema) {
      setError(mensajeDeError(problema));
    } finally {
      setEnviando(false);
    }
  }

  if (cerrada) {
    return (
      <Modal
        etiqueta="Caja"
        titulo="Caja cerrada"
        alCerrar={alTerminar}
        pie={
          <button type="button" className="boton boton--primario" onClick={alTerminar}>
            Listo
          </button>
        }
      >
        <ResumenSesion sesion={cerrada} />
      </Modal>
    );
  }

  return (
    <Modal
      etiqueta="Caja"
      titulo="Cerrar caja"
      alCerrar={alCerrar}
      pie={
        <>
          {error && <Aviso tipo="error">{error}</Aviso>}
          <button type="button" className="boton boton--secundario" onClick={alCerrar} disabled={enviando}>
            Cancelar
          </button>
          <button type="submit" form="formulario-cierre" className="boton boton--primario" disabled={enviando}>
            {enviando ? 'Cerrando…' : 'Cerrar caja'}
          </button>
        </>
      }
    >
      <ResumenSesion sesion={sesion} />
      <form id="formulario-cierre" className="caja-form" onSubmit={(e) => void confirmar(e)} noValidate>
        <div className="modal__grilla">
          <Campo
            etiqueta="Efectivo contado ($)"
            obligatorio
            autoFocus
            inputMode="decimal"
            valor={contado}
            alCambiar={(v) => {
              setContado(v);
              setErrorContado(undefined);
            }}
            error={errorContado}
            ayuda="Contá billetes y monedas de la caja."
          />
          <Campo etiqueta="Nota" maxLength={150} valor={nota} alCambiar={setNota} placeholder="Faltante, sobrante…" />
        </div>
        {diferencia !== null && (
          <p className={`caja-diferencia caja-diferencia--${diferencia === 0 ? 'cero' : diferencia > 0 ? 'sobra' : 'falta'}`}>
            {textoDiferencia(diferencia)} respecto de los {formatearDinero(sesion.esperadoCentavos)} esperados.
          </p>
        )}
        <Aviso tipo="info">Al cerrar, la sesión queda guardada y no se puede modificar.</Aviso>
      </form>
    </Modal>
  );
}
