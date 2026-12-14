/**
 * Pantalla de diagnóstico: confirma que la interfaz, el preload, el IPC y la base
 * funcionan, y muestra los datos que se anotan al medir en el equipo de referencia.
 */
import { useCallback, useEffect, useState } from 'react';

import type { InfoSistema } from '../../../shared/contratos';
import './diagnostico.css';

type Estado =
  | { tipo: 'cargando' }
  | { tipo: 'listo'; info: InfoSistema }
  | { tipo: 'error'; mensaje: string };

export default function PaginaDiagnostico() {
  const [estado, setEstado] = useState<Estado>({ tipo: 'cargando' });

  const aplicar = useCallback((resultado: Awaited<ReturnType<typeof window.kiosquito.sistema.info>>) => {
    setEstado(resultado.ok ? { tipo: 'listo', info: resultado.datos } : { tipo: 'error', mensaje: resultado.error.mensaje });
  }, []);

  const consultar = useCallback(() => window.kiosquito.sistema.info().then(aplicar), [aplicar]);

  useEffect(() => {
    void consultar();
  }, [consultar]);

  return (
    <main className="diagnostico">
      <header className="diagnostico__encabezado">
        <h1>Kiosquito</h1>
        <p>Diagnóstico del sistema</p>
      </header>

      {estado.tipo === 'cargando' && <p className="diagnostico__aviso">Consultando el sistema…</p>}
      {estado.tipo === 'error' && <p className="diagnostico__aviso diagnostico__aviso--error">{estado.mensaje}</p>}
      {estado.tipo === 'listo' && <TablaInfo info={estado.info} />}

      <button type="button" className="diagnostico__boton" onClick={() => void consultar()}>
        Actualizar
      </button>
    </main>
  );
}

function TablaInfo({ info }: { info: InfoSistema }) {
  const filas: Array<[string, string]> = [
    ['Versión de Kiosquito', `${info.version} (${info.variante === 'clasico' ? 'instalador clásico' : 'instalador moderno'})`],
    ['Tiempo de inicio', info.arranqueMs > 0 ? `${info.arranqueMs} ms` : 'midiendo…'],
    ['Sistema operativo', `${info.plataforma.sistema} ${info.plataforma.release} · ${info.plataforma.arquitectura}`],
    ['Memoria del equipo', `${info.plataforma.memoriaTotalMb} MB`],
    ['Electron / Chromium / Node', `${info.versiones.electron} / ${info.versiones.chrome} / ${info.versiones.node}`],
    ['SQLite', info.versiones.sqlite],
    ['Versión del esquema', String(info.base.versionEsquema)],
    ['Cierre anterior', info.base.cierreAnteriorLimpio ? 'Normal' : 'Inesperado (integridad verificada)'],
    ['Ubicación de los datos', info.base.ruta],
  ];

  return (
    <table className="diagnostico__tabla">
      <tbody>
        {filas.map(([etiqueta, valor]) => (
          <tr key={etiqueta}>
            <th scope="row">{etiqueta}</th>
            <td>{valor}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
