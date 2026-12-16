/**
 * Ajustes del propietario: datos del comercio, copias de seguridad, restauración,
 * contraseñas y código de recuperación.
 * Cada sección guarda por separado y muestra su propio resultado.
 */
import { Link } from 'react-router-dom';

import SeccionActualizaciones from '../actualizaciones/SeccionActualizaciones';
import SeccionLicencia from '../licencia/SeccionLicencia';
import SeccionMedicion from '../medicion/SeccionMedicion';
import RestaurarCopia from '../respaldos/RestaurarCopia';
import SeccionCopias from '../respaldos/SeccionCopias';
import Seccion from './Seccion';
import SeccionCodigo from './SeccionCodigo';
import SeccionComercio from './SeccionComercio';
import SeccionContrasenas from './SeccionContrasenas';
import './configuracion.css';

export default function PaginaConfiguracion() {
  return (
    <div className="configuracion">
      <header className="configuracion__encabezado">
        <div>
          <h1>Ajustes</h1>
          <p>Licencia, datos del comercio, copias de seguridad y acceso a Kiosquito.</p>
        </div>
        <Link className="boton boton--secundario" to="/diagnostico">
          Diagnóstico del sistema
        </Link>
      </header>

      <div className="configuracion__secciones">
        <SeccionMedicion />
        <SeccionLicencia />
        <SeccionComercio />
        <SeccionCopias />
        <Seccion
          titulo="Restaurar una copia"
          detalle="Reemplaza los datos de esta computadora por los de una copia (por ejemplo, después de un problema con el disco)."
        >
          <RestaurarCopia />
        </Seccion>
        <SeccionActualizaciones />
        <SeccionContrasenas />
        <SeccionCodigo />
      </div>
    </div>
  );
}
