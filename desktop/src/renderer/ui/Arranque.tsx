import { useEffect, useState } from 'react';

import logo from '../assets/logo.png';
import './arranque.css';

/** A partir de acá se avisa que puede tardar, para que nadie piense que se colgó y la cierre. */
const DEMORA_MS = 5_000;

/**
 * Lo que se ve al abrir Kiosquito mientras el proceso principal verifica la licencia. Mismo
 * diseño que la marca de index.html: el paso de uno a otro no se nota. Dura lo que dura la
 * verificación, sin demoras artificiales.
 */
export default function Arranque() {
  const [demorado, setDemorado] = useState(false);

  useEffect(() => {
    const temporizador = window.setTimeout(() => setDemorado(true), DEMORA_MS);
    return () => window.clearTimeout(temporizador);
  }, []);

  return (
    <div className="arranque" role="status" aria-live="polite">
      <img className="arranque__logo" src={logo} alt="Kiosquito" />
      <div className="arranque__barra" aria-hidden="true" />
      <p className="arranque__texto">Abriendo Kiosquito…</p>
      {demorado && <p className="arranque__demora">La primera vez del día puede tardar un poco más.</p>}
    </div>
  );
}
