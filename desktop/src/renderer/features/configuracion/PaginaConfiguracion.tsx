/**
 * Ajustes del propietario: datos del comercio, contraseñas y código de recuperación.
 * Cada sección guarda por separado y muestra su propio resultado.
 */
import { Link } from 'react-router-dom';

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
          <p>Datos del comercio y acceso a Kiosquito.</p>
        </div>
        <Link className="boton boton--secundario" to="/diagnostico">
          Diagnóstico del sistema
        </Link>
      </header>

      <div className="configuracion__secciones">
        <SeccionComercio />
        <SeccionContrasenas />
        <SeccionCodigo />
      </div>
    </div>
  );
}
