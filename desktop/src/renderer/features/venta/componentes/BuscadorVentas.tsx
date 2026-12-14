import type { KeyboardEvent, Ref } from 'react';

import lupa from '../../../assets/iconos/lupa.svg';
import '../estilos/BuscadorVentas.css';

interface BuscadorVentasProps {
  value: string;
  onChange: (valor: string) => void;
  onKeyDown: (evento: KeyboardEvent<HTMLInputElement>) => void;
  ref: Ref<HTMLInputElement>;
}

/** Buscador y entrada del lector de códigos: el foco vuelve siempre acá. */
export default function BuscadorVentas({ value, onChange, onKeyDown, ref }: BuscadorVentasProps) {
  return (
    <div className="ventas-buscador">
      <span className="buscador-icono">
        <img src={lupa} alt="" aria-hidden="true" />
      </span>

      <input
        ref={ref}
        type="text"
        placeholder="Escaneá o buscá por nombre o código (6* para varias unidades)"
        aria-label="Buscar producto o escanear código"
        value={value}
        onChange={(evento) => onChange(evento.target.value)}
        onKeyDown={onKeyDown}
        autoFocus
        autoComplete="off"
        spellCheck={false}
      />

      {value && (
        <button type="button" className="limpiar-busqueda" onClick={() => onChange('')} aria-label="Limpiar búsqueda">
          ×
        </button>
      )}
    </div>
  );
}
