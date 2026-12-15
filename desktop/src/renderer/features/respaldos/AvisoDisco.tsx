/**
 * Aviso de poco espacio en disco, para ambos roles. Con muy poco espacio el programa deja de
 * registrar operaciones nuevas (lo controla el proceso principal) y esto explica por qué.
 */
import { useCallback, useEffect, useState } from 'react';

import type { EstadoDisco } from '../../../shared/modelos';
import { useSesion } from '../../app/sesion/contexto';
import { tamanoLegible } from './formato';
import './respaldos.css';

const CADA_MS = 5 * 60_000;

export default function AvisoDisco() {
  const { perfil } = useSesion();
  const [disco, setDisco] = useState<EstadoDisco | null>(null);

  const revisar = useCallback(() => {
    window.kiosquito.sistema.disco().then(
      (resultado) => {
        if (resultado.ok) setDisco(resultado.datos);
      },
      () => undefined,
    );
  }, []);

  useEffect(() => {
    revisar();
    const intervalo = window.setInterval(revisar, CADA_MS);
    return () => window.clearInterval(intervalo);
  }, [revisar]);

  if (!disco || (disco.nivel !== 'BAJO' && disco.nivel !== 'CRITICO')) return null;
  const libre = tamanoLegible(disco.libreBytes);
  const quien = perfil.rol === 'OWNER' ? 'Liberá espacio' : 'Avisale al dueño';
  return (
    <div className={`aviso-disco aviso-disco--${disco.nivel.toLowerCase()}`} role="alert">
      <span>
        {disco.nivel === 'CRITICO'
          ? `Disco casi lleno (quedan ${libre}). Para proteger los datos no se registran ventas ni cambios hasta liberar espacio. ${quien}.`
          : `Queda poco espacio en el disco (${libre}). ${quien} pronto para que Kiosquito siga funcionando.`}
      </span>
      <button type="button" className="boton boton--secundario boton--chico" onClick={revisar}>
        Volver a revisar
      </button>
    </div>
  );
}
