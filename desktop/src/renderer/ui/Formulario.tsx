/**
 * Piezas de formulario comunes (asistente, ingreso, configuración).
 * Etiquetas siempre visibles, error debajo del campo y anunciado a lectores de pantalla.
 */
import { useId, useState, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes } from 'react';

import ocultar from '../assets/iconos/hide.svg';
import candado from '../assets/iconos/password.svg';
import mostrar from '../assets/iconos/show.svg';
import './formulario.css';

interface PropsCampo extends Omit<InputHTMLAttributes<HTMLInputElement>, 'id' | 'onChange' | 'value'> {
  etiqueta: string;
  valor: string;
  alCambiar: (valor: string) => void;
  error?: string | undefined;
  ayuda?: string | undefined;
  obligatorio?: boolean;
}

export function Campo({
  etiqueta,
  valor,
  alCambiar,
  error,
  ayuda,
  obligatorio = false,
  className,
  ...resto
}: PropsCampo) {
  const id = useId();
  const idDetalle = `${id}-detalle`;
  return (
    <div className="campo">
      <label htmlFor={id} className="campo__etiqueta">
        {etiqueta}
        {resto.disabled ? null : obligatorio ? (
          <span className="campo__obligatorio"> *</span>
        ) : (
          <span className="campo__opcional"> (opcional)</span>
        )}
      </label>
      <input
        {...resto}
        id={id}
        className={`campo__entrada${className ? ` ${className}` : ''}${error ? ' campo__entrada--error' : ''}`}
        value={valor}
        onChange={(evento) => alCambiar(evento.target.value)}
        aria-invalid={error ? true : undefined}
        aria-describedby={error || ayuda ? idDetalle : undefined}
      />
      {error ? (
        <p id={idDetalle} className="campo__error" role="alert">
          {error}
        </p>
      ) : (
        ayuda && (
          <p id={idDetalle} className="campo__ayuda">
            {ayuda}
          </p>
        )
      )}
    </div>
  );
}

interface PropsContrasena {
  etiqueta: string;
  valor: string;
  alCambiar: (valor: string) => void;
  error?: string | undefined;
  ayuda?: string | undefined;
  autoFocus?: boolean;
  autoComplete?: 'current-password' | 'new-password';
  nombre?: string;
}

export function CampoContrasena({
  etiqueta,
  valor,
  alCambiar,
  error,
  ayuda,
  autoFocus,
  autoComplete = 'new-password',
  nombre,
}: PropsContrasena) {
  const id = useId();
  const idDetalle = `${id}-detalle`;
  const [visible, setVisible] = useState(false);
  return (
    <div className="campo">
      <label htmlFor={id} className="campo__etiqueta">
        {etiqueta}
      </label>
      <div className={`campo__envoltura${error ? ' campo__envoltura--error' : ''}`}>
        <img className="campo__icono" src={candado} alt="" />
        <input
          id={id}
          name={nombre}
          className="campo__entrada campo__entrada--icono"
          type={visible ? 'text' : 'password'}
          value={valor}
          onChange={(evento) => alCambiar(evento.target.value)}
          autoFocus={autoFocus}
          autoComplete={autoComplete}
          spellCheck={false}
          aria-invalid={error ? true : undefined}
          aria-describedby={error || ayuda ? idDetalle : undefined}
        />
        <button
          type="button"
          className="campo__ver"
          onClick={() => setVisible((v) => !v)}
          aria-label={visible ? 'Ocultar contraseña' : 'Mostrar contraseña'}
          title={visible ? 'Ocultar contraseña' : 'Mostrar contraseña'}
        >
          <img src={visible ? ocultar : mostrar} alt="" />
        </button>
      </div>
      {error ? (
        <p id={idDetalle} className="campo__error" role="alert">
          {error}
        </p>
      ) : (
        ayuda && (
          <p id={idDetalle} className="campo__ayuda">
            {ayuda}
          </p>
        )
      )}
    </div>
  );
}

export function Aviso({ tipo, children }: { tipo: 'error' | 'exito' | 'info'; children: ReactNode }) {
  return (
    <div className={`aviso aviso--${tipo}`} role={tipo === 'error' ? 'alert' : 'status'}>
      {children}
    </div>
  );
}

interface PropsSeleccion extends Omit<SelectHTMLAttributes<HTMLSelectElement>, 'id' | 'onChange' | 'value'> {
  etiqueta: string;
  valor: string;
  alCambiar: (valor: string) => void;
  error?: string | undefined;
  ayuda?: string | undefined;
  obligatorio?: boolean;
  children: ReactNode;
}

export function CampoSeleccion({ etiqueta, valor, alCambiar, error, ayuda, obligatorio = false, children, ...resto }: PropsSeleccion) {
  const id = useId();
  const idDetalle = `${id}-detalle`;
  return (
    <div className="campo">
      <label htmlFor={id} className="campo__etiqueta">
        {etiqueta}
        {obligatorio && <span className="campo__obligatorio"> *</span>}
      </label>
      <select
        {...resto}
        id={id}
        className={`campo__entrada campo__seleccion${error ? ' campo__entrada--error' : ''}`}
        value={valor}
        onChange={(evento) => alCambiar(evento.target.value)}
        aria-invalid={error ? true : undefined}
        aria-describedby={error || ayuda ? idDetalle : undefined}
      >
        {children}
      </select>
      {error ? (
        <p id={idDetalle} className="campo__error" role="alert">
          {error}
        </p>
      ) : (
        ayuda && (
          <p id={idDetalle} className="campo__ayuda">
            {ayuda}
          </p>
        )
      )}
    </div>
  );
}

export function CasillaVerificacion({
  etiqueta,
  detalle,
  marcada,
  alCambiar,
}: {
  etiqueta: string;
  detalle?: string;
  marcada: boolean;
  alCambiar: (marcada: boolean) => void;
}) {
  const id = useId();
  return (
    <label className="casilla" htmlFor={id}>
      <input id={id} type="checkbox" checked={marcada} onChange={(evento) => alCambiar(evento.target.checked)} />
      <span>
        <strong>{etiqueta}</strong>
        {detalle && <small>{detalle}</small>}
      </span>
    </label>
  );
}
