/** Inicio (propietario): versión nueva disponible, o actualización recién instalada. */
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';

import type { EstadoActualizaciones } from '../../../shared/modelos';
import { Aviso } from '../../ui/Formulario';
import '../respaldos/respaldos.css';

const TRES_DIAS = 3 * 24 * 60 * 60 * 1000;

export default function AvisoActualizacion() {
  const [estado, setEstado] = useState<EstadoActualizaciones | null>(null);
  const [reciente, setReciente] = useState<EstadoActualizaciones['ultimoResultado']>(null);

  useEffect(() => {
    void window.kiosquito.actualizaciones.estado().then((r) => {
      if (!r.ok) return;
      setEstado(r.datos);
      const ultimo = r.datos.ultimoResultado;
      if (ultimo?.tipo === 'ACTUALIZADA' && Date.now() - new Date(ultimo.en).getTime() < TRES_DIAS) setReciente(ultimo);
    });
  }, []);

  if (!estado) return null;
  if (estado.disponible && ['DISPONIBLE', 'DESCARGADA'].includes(estado.fase)) {
    return (
      <div className="aviso-copias" data-prueba="aviso-actualizacion">
        <Aviso tipo="info">Hay una versión nueva de Kiosquito ({estado.disponible.version}). Instalala cuando te quede cómodo.</Aviso>
        <Link className="boton boton--secundario" to="/configuracion">
          Ver la actualización
        </Link>
      </div>
    );
  }
  if (reciente) {
    return (
      <div className="aviso-copias" data-prueba="aviso-actualizacion">
        <Aviso tipo="exito">Kiosquito se actualizó a la versión {reciente.hacia}.</Aviso>
      </div>
    );
  }
  return null;
}
