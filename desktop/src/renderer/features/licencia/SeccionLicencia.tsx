/** Ajustes › Licencia: estado, revisión con el servidor y activación. */
import { useState } from 'react';

import { llamar, mensajeDeError } from '../../api/llamar';
import { useSesion } from '../../app/sesion/contexto';
import { fechaHoraCorta } from '../../ui/texto';
import { Aviso } from '../../ui/Formulario';
import Seccion from '../configuracion/Seccion';
import FormularioActivacion from './FormularioActivacion';
import { textoDeModo } from './textos';
import './licencia.css';

export default function SeccionLicencia() {
  const { licencia, establecerLicencia } = useSesion();
  const [revisando, setRevisando] = useState(false);
  const [mensaje, setMensaje] = useState<{ tipo: 'exito' | 'error'; texto: string } | null>(null);

  async function revisar() {
    setRevisando(true);
    setMensaje(null);
    try {
      const estado = await llamar(window.kiosquito.licencia.revisar());
      establecerLicencia(estado);
      setMensaje({ tipo: 'exito', texto: 'Licencia revisada con el servidor.' });
    } catch (problema) {
      setMensaje({ tipo: 'error', texto: mensajeDeError(problema) });
    } finally {
      setRevisando(false);
    }
  }

  const activa = licencia.modo === 'ACTIVA';
  return (
    <Seccion
      titulo="Licencia"
      detalle="Cada licencia es de una sola computadora. Kiosquito la revisa con el servidor cuando hay Internet, sin bloquearse si no hay."
    >
      <div className="configuracion__formulario">
        <div className={`licencia__estado licencia__estado--${activa ? 'activa' : licencia.puedeOperar ? 'prueba' : 'consulta'}`}>
          <strong data-prueba="licencia-estado">{textoDeModo(licencia)}</strong>
          <dl>
            {licencia.clase && (
              <div>
                <dt>Tipo</dt>
                <dd>{licencia.clase === 'ADICIONAL' ? 'Licencia adicional' : 'Licencia'}</dd>
              </div>
            )}
            {licencia.modo === 'PRUEBA' && licencia.venceEn && (
              <div>
                <dt>Vence</dt>
                <dd>{fechaHoraCorta(licencia.venceEn)}</dd>
              </div>
            )}
            {!activa && licencia.titular && (
              <div>
                <dt>Email</dt>
                <dd>{licencia.titular}</dd>
              </div>
            )}
            <div>
              <dt>Última revisión</dt>
              <dd>{licencia.ultimaRevision ? fechaHoraCorta(licencia.ultimaRevision) : '—'}</dd>
            </div>
          </dl>
          {(activa || licencia.modo === 'PRUEBA' || licencia.modo === 'PRUEBA_VENCIDA' || licencia.modo === 'BAJA') && (
            <button type="button" className="boton boton--secundario" onClick={() => void revisar()} disabled={revisando}>
              {revisando ? 'Revisando…' : 'Revisar ahora'}
            </button>
          )}
        </div>
        {mensaje && <Aviso tipo={mensaje.tipo}>{mensaje.texto}</Aviso>}
        {!activa && licencia.modo !== 'MEDICION' && <FormularioActivacion alCambiar={establecerLicencia} ofrecerPrueba={licencia.modo === 'SIN_LICENCIA'} />}
      </div>
    </Seccion>
  );
}
