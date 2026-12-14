/**
 * Categorías (solo el propietario): crear, renombrar y eliminar las que no se usan.
 */
import { useState, type FormEvent } from 'react';

import type { Categoria } from '../../../../shared/modelos';
import { llamar, mensajeDeError } from '../../../api/llamar';
import { Aviso, Campo } from '../../../ui/Formulario';
import Modal from '../../../ui/Modal';

interface Props {
  categorias: Categoria[];
  alCerrar: () => void;
  alCambiar: () => void;
}

export default function ModalCategorias({ categorias, alCerrar, alCambiar }: Props) {
  const [nueva, setNueva] = useState('');
  const [editando, setEditando] = useState<{ id: number; nombre: string } | null>(null);
  const [aviso, setAviso] = useState<{ tipo: 'error' | 'exito'; texto: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);

  async function ejecutar(pedido: () => Promise<unknown>, exito: string) {
    setOcupado(true);
    try {
      await pedido();
      setAviso({ tipo: 'exito', texto: exito });
      alCambiar();
      return true;
    } catch (problema) {
      setAviso({ tipo: 'error', texto: mensajeDeError(problema) });
      return false;
    } finally {
      setOcupado(false);
    }
  }

  async function crear(evento: FormEvent) {
    evento.preventDefault();
    if (nueva.trim() === '') return;
    if (await ejecutar(() => llamar(window.kiosquito.categorias.crear({ nombre: nueva })), `Categoría «${nueva.trim()}» creada.`)) {
      setNueva('');
    }
  }

  async function renombrar(evento: FormEvent) {
    evento.preventDefault();
    if (!editando || editando.nombre.trim() === '') return;
    const { id, nombre } = editando;
    if (await ejecutar(() => llamar(window.kiosquito.categorias.renombrar({ id, nombre })), 'Categoría renombrada.')) {
      setEditando(null);
    }
  }

  return (
    <Modal
      etiqueta="Inventario"
      titulo="Categorías"
      alCerrar={alCerrar}
      pie={
        <button type="button" className="boton boton--primario" onClick={alCerrar}>
          Listo
        </button>
      }
    >
      <form className="categorias__nueva" onSubmit={(e) => void crear(e)} noValidate>
        <Campo etiqueta="Nueva categoría" obligatorio maxLength={40} valor={nueva} alCambiar={setNueva} placeholder="Golosinas" autoFocus />
        <button type="submit" className="boton boton--primario" disabled={ocupado || nueva.trim() === ''}>
          Agregar
        </button>
      </form>

      {aviso && <Aviso tipo={aviso.tipo}>{aviso.texto}</Aviso>}

      {categorias.length === 0 ? (
        <p className="categorias__vacio">Todavía no hay categorías. Sirven para filtrar productos al vender.</p>
      ) : (
        <ul className="categorias__lista">
          {categorias.map((categoria) => (
            <li key={categoria.id} className="categorias__item">
              {editando?.id === categoria.id ? (
                <form className="categorias__edicion" onSubmit={(e) => void renombrar(e)} noValidate>
                  <input
                    className="campo__entrada"
                    aria-label={`Nuevo nombre para ${categoria.nombre}`}
                    maxLength={40}
                    value={editando.nombre}
                    autoFocus
                    onChange={(e) => setEditando({ id: categoria.id, nombre: e.target.value })}
                  />
                  <button type="submit" className="boton boton--primario boton--chico" disabled={ocupado}>
                    Guardar
                  </button>
                  <button type="button" className="boton boton--secundario boton--chico" onClick={() => setEditando(null)}>
                    Cancelar
                  </button>
                </form>
              ) : (
                <>
                  <div className="categorias__datos">
                    <strong>{categoria.nombre}</strong>
                    <span>
                      {categoria.productos === 0 ? 'Sin productos' : `${categoria.productos} ${categoria.productos === 1 ? 'producto' : 'productos'}`}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="boton boton--enlace"
                    onClick={() => {
                      setAviso(null);
                      setEditando({ id: categoria.id, nombre: categoria.nombre });
                    }}
                  >
                    Renombrar
                  </button>
                  <button
                    type="button"
                    className="boton boton--enlace categorias__eliminar"
                    disabled={ocupado}
                    onClick={() =>
                      void ejecutar(
                        () => llamar(window.kiosquito.categorias.eliminar({ id: categoria.id })),
                        `Categoría «${categoria.nombre}» eliminada.`,
                      )
                    }
                  >
                    Eliminar
                  </button>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}
