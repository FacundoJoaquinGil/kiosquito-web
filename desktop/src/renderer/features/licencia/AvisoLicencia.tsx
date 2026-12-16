/**
 * Aviso arriba de todas las pantallas: días de prueba que quedan o modo consulta.
 * El propietario tiene el acceso a activar; el empleado, la indicación de avisarle.
 */
import { Link } from 'react-router-dom';

import { useSesion } from '../../app/sesion/contexto';
import { textoDeModo } from './textos';
import './licencia.css';

export default function AvisoLicencia() {
  const { perfil, licencia } = useSesion();
  if (licencia.modo === 'ACTIVA') return null;
  const consulta = !licencia.puedeOperar;
  if (licencia.modo === 'MEDICION') {
    return (
      <div className="aviso-licencia aviso-licencia--consulta" role="status" data-prueba="aviso-licencia">
        <span>{textoDeModo(licencia)}</span>
      </div>
    );
  }
  const texto = consulta
    ? `${textoDeModo(licencia)} Kiosquito está en modo consulta: podés ver los datos y hacer copias, pero no registrar ventas ni cambios.`
    : textoDeModo(licencia);
  return (
    <div className={`aviso-licencia aviso-licencia--${consulta ? 'consulta' : 'prueba'}`} role={consulta ? 'alert' : 'status'} data-prueba="aviso-licencia">
      <span>{texto}</span>
      {perfil.rol === 'OWNER' ? (
        <Link className="boton boton--secundario boton--chico" to="/configuracion">
          Activar licencia
        </Link>
      ) : (
        consulta && <strong>Avisale al dueño.</strong>
      )}
    </div>
  );
}
