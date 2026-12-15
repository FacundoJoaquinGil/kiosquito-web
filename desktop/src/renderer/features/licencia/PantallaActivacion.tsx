/** Primera pantalla de una instalación nueva: activar la licencia o empezar la prueba. */
import { useSesion } from '../../app/sesion/contexto';
import { Aviso } from '../../ui/Formulario';
import MarcoAcceso from '../acceso/MarcoAcceso';
import FormularioActivacion from './FormularioActivacion';
import { textoDeModo } from './textos';

export default function PantallaActivacion() {
  const { licencia, establecerLicencia } = useSesion();
  return (
    <MarcoAcceso ancho="amplio">
      <div className="acceso__formulario">
        <header className="acceso__encabezado">
          <h1>Bienvenido a Kiosquito</h1>
          <p>Para empezar, activá tu licencia o probá Kiosquito gratis durante 7 días.</p>
        </header>
        {licencia.modo !== 'SIN_LICENCIA' && <Aviso tipo="error">{textoDeModo(licencia)}</Aviso>}
        {!licencia.servidorConfigurado && (
          <Aviso tipo="error">Esta compilación de Kiosquito no tiene configurado el servidor de licencias.</Aviso>
        )}
        <FormularioActivacion alCambiar={establecerLicencia} ofrecerPrueba={licencia.modo === 'SIN_LICENCIA'} />
      </div>
    </MarcoAcceso>
  );
}
