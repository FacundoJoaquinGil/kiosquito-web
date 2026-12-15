/**
 * Recordatorio en Inicio para el propietario: copias sin configurar, sin carpeta externa,
 * pendientes de pasar al pendrive o demasiado viejas.
 */
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';

import type { EstadoRespaldos } from '../../../shared/modelos';
import { Aviso } from '../../ui/Formulario';
import { DIAS_SIN_COPIA_AVISO, haceCuanto } from './formato';
import './respaldos.css';

function mensaje(estado: EstadoRespaldos): string | null {
  if (!estado.configurado) return 'Todavía no configuraste las copias de seguridad. Si la computadora se rompe, se perderían todos los datos.';
  if (estado.ultimaCorrecta === null) return 'Las copias están activadas pero todavía no se hizo ninguna.';
  if (Date.now() - new Date(estado.ultimaCorrecta).getTime() > DIAS_SIN_COPIA_AVISO * 24 * 60 * 60 * 1000) {
    return `La última copia de seguridad es de ${haceCuanto(estado.ultimaCorrecta)}.`;
  }
  if (estado.pendientes > 0) return 'Hay copias esperando que conectes el pendrive o la carpeta elegida.';
  if (estado.carpeta === null) return 'Las copias se guardan solo en esta computadora. Elegí un pendrive o disco externo.';
  return null;
}

export default function AvisoCopias() {
  const [estado, setEstado] = useState<EstadoRespaldos | null>(null);

  useEffect(() => {
    void window.kiosquito.respaldos.estado().then((resultado) => {
      if (resultado.ok) setEstado(resultado.datos);
    });
  }, []);

  const texto = estado ? mensaje(estado) : null;
  if (!texto) return null;
  return (
    <div className="aviso-copias" data-prueba="aviso-copias">
      <Aviso tipo="info">{texto}</Aviso>
      <Link className="boton boton--secundario" to="/configuracion">
        Ir a copias de seguridad
      </Link>
    </div>
  );
}
