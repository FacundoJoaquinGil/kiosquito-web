import { describe, expect, it, vi } from 'vitest';

import type { InfoSistema, Rol } from '../src/shared/contratos';
import { ErrorDominio } from '../src/shared/errores';
import { crearProcesador, type Manejadores, type Remitente } from '../src/main/ipc/procesador';

const INFO = { version: '1' } as InfoSistema;
const VALIDO: Remitente = { id: 1, url: 'app://kiosquito/index.html' };

function crear(opciones: { info?: () => InfoSistema; rol?: Rol | null } = {}) {
  const registrarError = vi.fn();
  // Solo sistema:info: el resto de los canales se prueba con los servicios reales en acceso.test.ts.
  const manejadores = { 'sistema:info': opciones.info ?? (() => INFO) } as Partial<Manejadores> as Manejadores;
  const procesar = crearProcesador({
    manejadores,
    rolActual: () => opciones.rol ?? null,
    remitenteValido: (r) => r.id === 1 && r.url?.startsWith('app://kiosquito/') === true,
    registrarError,
  });
  return { procesar, registrarError };
}

describe('procesador IPC', () => {
  it('responde con los datos del servicio', async () => {
    const { procesar } = crear();
    expect(await procesar('sistema:info', VALIDO, undefined)).toEqual({ ok: true, datos: INFO });
  });

  it('rechaza canales desconocidos, incluso nombres heredados de Object', async () => {
    const { procesar } = crear();
    for (const canal of ['ventas:borrarTodo', 'toString', '__proto__', 'constructor']) {
      const resultado = await procesar(canal, VALIDO, undefined);
      expect(resultado).toMatchObject({ ok: false, error: { codigo: 'CANAL_DESCONOCIDO' } });
    }
  });

  it('rechaza mensajes de otra ventana o de otro origen y lo registra', async () => {
    const { procesar, registrarError } = crear();
    expect(await procesar('sistema:info', { id: 2, url: VALIDO.url }, undefined)).toMatchObject({
      ok: false,
      error: { codigo: 'REMITENTE_INVALIDO' },
    });
    expect(await procesar('sistema:info', { id: 1, url: 'https://sitio-malicioso.example/' }, undefined)).toMatchObject({
      ok: false,
      error: { codigo: 'REMITENTE_INVALIDO' },
    });
    expect(registrarError).toHaveBeenCalledTimes(2);
  });

  it('rechaza entradas que no cumplen el contrato', async () => {
    const { procesar } = crear();
    expect(await procesar('sistema:info', VALIDO, { inesperado: true })).toMatchObject({
      ok: false,
      error: { codigo: 'ENTRADA_INVALIDA' },
    });
  });

  it('devuelve el mensaje de un error de dominio', async () => {
    const { procesar } = crear({
      info: () => {
        throw new ErrorDominio('BASE_DANADA', 'Mensaje para el comerciante');
      },
    });
    expect(await procesar('sistema:info', VALIDO, undefined)).toEqual({
      ok: false,
      error: { codigo: 'BASE_DANADA', mensaje: 'Mensaje para el comerciante' },
    });
  });

  it('oculta los detalles de errores inesperados y los registra', async () => {
    const { procesar, registrarError } = crear({
      info: () => {
        throw new Error('detalle interno con ruta C:\\secreto');
      },
    });
    const resultado = await procesar('sistema:info', VALIDO, undefined);
    expect(resultado).toMatchObject({ ok: false, error: { codigo: 'ERROR_INTERNO' } });
    expect(JSON.stringify(resultado)).not.toContain('secreto');
    expect(registrarError).toHaveBeenCalledOnce();
  });
});
