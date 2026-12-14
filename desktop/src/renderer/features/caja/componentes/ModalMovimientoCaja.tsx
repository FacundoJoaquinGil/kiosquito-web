/** Ingreso o egreso manual de efectivo, con descripción obligatoria. */
import { useState, type FormEvent } from 'react';

import { formatearDinero, parsearImporte } from '../../../../shared/dinero';
import type { SesionCaja } from '../../../../shared/modelos';
import { llamar, mensajeDeError } from '../../../api/llamar';
import { Aviso, Campo } from '../../../ui/Formulario';
import Modal from '../../../ui/Modal';

interface Props {
  tipo: 'INGRESO' | 'EGRESO';
  sesion: SesionCaja;
  alCerrar: () => void;
  alRegistrar: (sesion: SesionCaja) => void;
}

export default function ModalMovimientoCaja({ tipo, sesion, alCerrar, alRegistrar }: Props) {
  const ingreso = tipo === 'INGRESO';
  const [importe, setImporte] = useState('');
  const [descripcion, setDescripcion] = useState('');
  const [errores, setErrores] = useState<{ importe?: string; descripcion?: string }>({});
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const centavos = parsearImporte(importe);

  async function guardar(evento: FormEvent) {
    evento.preventDefault();
    const encontrados: { importe?: string; descripcion?: string } = {};
    if (centavos === null || centavos <= 0) encontrados.importe = 'Escribí un importe mayor a cero.';
    else if (!ingreso && centavos > sesion.esperadoCentavos) {
      encontrados.importe = `En la caja debería haber ${formatearDinero(sesion.esperadoCentavos)}.`;
    }
    if (descripcion.trim() === '') encontrados.descripcion = ingreso ? '¿De dónde viene el dinero?' : '¿En qué se usó el dinero?';
    setErrores(encontrados);
    if (Object.keys(encontrados).length > 0 || centavos === null) return;
    setEnviando(true);
    setError(null);
    try {
      alRegistrar(await llamar(window.kiosquito.caja.registrar({ tipo, importeCentavos: centavos, descripcion })));
    } catch (problema) {
      setError(mensajeDeError(problema));
    } finally {
      setEnviando(false);
    }
  }

  const resultante = centavos === null ? null : sesion.esperadoCentavos + (ingreso ? centavos : -centavos);

  return (
    <Modal
      etiqueta="Caja"
      titulo={ingreso ? 'Ingreso de efectivo' : 'Egreso de efectivo'}
      alCerrar={alCerrar}
      pie={
        <>
          {error && <Aviso tipo="error">{error}</Aviso>}
          <button type="button" className="boton boton--secundario" onClick={alCerrar} disabled={enviando}>
            Cancelar
          </button>
          <button type="submit" form="formulario-movimiento-caja" className="boton boton--primario" disabled={enviando}>
            {enviando ? 'Guardando…' : ingreso ? 'Registrar ingreso' : 'Registrar egreso'}
          </button>
        </>
      }
    >
      <form id="formulario-movimiento-caja" className="caja-form" onSubmit={(e) => void guardar(e)} noValidate>
        <Campo
          etiqueta="Importe ($)"
          obligatorio
          autoFocus
          inputMode="decimal"
          valor={importe}
          alCambiar={(v) => {
            setImporte(v);
            setErrores(({ importe: _quitado, ...resto }) => resto);
          }}
          error={errores.importe}
          ayuda={
            resultante !== null && resultante >= 0
              ? `Efectivo esperado después: ${formatearDinero(resultante)}.`
              : `Efectivo esperado ahora: ${formatearDinero(sesion.esperadoCentavos)}.`
          }
        />
        <Campo
          etiqueta="Descripción"
          obligatorio
          maxLength={150}
          valor={descripcion}
          alCambiar={(v) => {
            setDescripcion(v);
            setErrores(({ descripcion: _quitado, ...resto }) => resto);
          }}
          error={errores.descripcion}
          placeholder={ingreso ? 'Cambio del banco' : 'Pago al repartidor de bebidas'}
        />
      </form>
    </Modal>
  );
}
