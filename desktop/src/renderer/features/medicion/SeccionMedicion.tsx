/**
 * Ajustes › Medición: solo en la compilación de medición (etapa 11). Muestra el tiempo de inicio,
 * la memoria y los tiempos de cada operación, y tiene herramientas para cargar la PC de prueba.
 * Todo queda anotado cada 5 minutos en los archivos medicion-*.csv de la carpeta de registros.
 */
import { useCallback, useEffect, useState } from 'react';

import type { EstadoMedicion } from '../../../shared/modelos';
import { llamar, mensajeDeError } from '../../api/llamar';
import { fechaHoraCorta } from '../../ui/texto';
import { Aviso } from '../../ui/Formulario';
import Seccion from '../configuracion/Seccion';
import './medicion.css';

const NOMBRES: Record<string, string> = {
  'interfaz:busqueda': 'Búsqueda en Ventas (hasta verse)',
  'ventas:registrar': 'Confirmar una venta',
  'jornada:venta': 'Venta simulada',
  'productos:listar': 'Leer el catálogo',
  'respaldos:crear': 'Copia de seguridad',
  'registro:delDia': 'Registro del día',
  'reportes:periodo': 'Estadísticas',
};

export default function SeccionMedicion() {
  const [estado, setEstado] = useState<EstadoMedicion | null>(null);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const actualizar = useCallback(() => {
    window.kiosquito.medicion.estado().then(
      (r) => {
        if (r.ok) setEstado(r.datos);
      },
      () => undefined,
    );
  }, []);

  useEffect(() => {
    actualizar();
    const intervalo = window.setInterval(actualizar, 10_000);
    return () => window.clearInterval(intervalo);
  }, [actualizar]);

  async function correr(nombre: string, accion: () => Promise<EstadoMedicion>) {
    setOcupado(nombre);
    setError(null);
    try {
      setEstado(await accion());
    } catch (problema) {
      setError(mensajeDeError(problema));
    } finally {
      setOcupado(null);
    }
  }

  if (!estado?.activa) return null;
  const m = estado.memoria;
  return (
    <Seccion
      titulo="Medición"
      detalle="Solo en la compilación de medición. Cada 5 minutos se anotan memoria y tiempos en la carpeta de registros: mandala al terminar las pruebas."
    >
      <div className="configuracion__formulario">
        <div className="medicion__cifras">
          <div>
            <span>Inicio (hasta ver la ventana)</span>
            <strong>{estado.arranqueMs === null ? '—' : `${(estado.arranqueMs / 1000).toFixed(1)} s`}</strong>
          </div>
          <div>
            <span>Memoria de Kiosquito</span>
            <strong>{m ? `${m.totalMb} MB` : '—'}</strong>
            {m && (
              <small>
                principal {m.principalMb} · ventana {m.ventanaMb} · gráficos {m.gpuMb} · otros {m.otrosMb}
              </small>
            )}
          </div>
          <div>
            <span>Memoria libre de la PC</span>
            <strong>{m ? `${m.libreSistemaMb} MB` : '—'}</strong>
          </div>
          <div>
            <span>Abierta hace</span>
            <strong>{estado.minutosAbierta} min</strong>
            <small>base de datos: {estado.baseMb} MB</small>
          </div>
        </div>

        <div className="medicion__herramientas">
          <button
            type="button"
            className="boton boton--secundario"
            disabled={ocupado !== null}
            onClick={() => void correr('carga', () => llamar(window.kiosquito.medicion.cargarProductos({ cantidad: 10_000 })))}
          >
            {ocupado === 'carga' ? 'Cargando…' : 'Cargar 10.000 productos de prueba'}
          </button>
          <button
            type="button"
            className="boton boton--secundario"
            disabled={ocupado !== null}
            onClick={() => void correr('jornada', () => llamar(window.kiosquito.medicion.simularJornada({ ventas: 300 })))}
          >
            {ocupado === 'jornada' ? 'Simulando…' : 'Simular una jornada (300 ventas)'}
          </button>
          <button type="button" className="boton boton--enlace" onClick={() => void llamar(window.kiosquito.medicion.abrirCarpeta())}>
            Abrir la carpeta de registros
          </button>
        </div>
        {estado.ultimaCarga && (
          <Aviso tipo="info">
            Se cargaron {estado.ultimaCarga.cantidad.toLocaleString('es-AR')} productos en {(estado.ultimaCarga.ms / 1000).toFixed(1)} s.
          </Aviso>
        )}
        {estado.ultimaJornada && (
          <Aviso tipo="info">
            Jornada simulada: {estado.ultimaJornada.ventas} ventas en {(estado.ultimaJornada.ms / 1000).toFixed(1)} s · por venta: promedio{' '}
            {estado.ultimaJornada.promedioMs} ms, 95 % por debajo de {estado.ultimaJornada.p95Ms} ms, la más lenta {estado.ultimaJornada.maximoMs} ms.
          </Aviso>
        )}
        {error && <Aviso tipo="error">{error}</Aviso>}

        {estado.tiempos.length > 0 && (
          <table className="medicion__tabla">
            <thead>
              <tr>
                <th>Operación</th>
                <th>Veces</th>
                <th>Promedio</th>
                <th>95 % por debajo de</th>
                <th>Máximo</th>
              </tr>
            </thead>
            <tbody>
              {estado.tiempos.map((t) => (
                <tr key={t.nombre}>
                  <td>{NOMBRES[t.nombre] ?? t.nombre}</td>
                  <td>{t.cantidad}</td>
                  <td>{t.promedioMs} ms</td>
                  <td>{t.p95Ms} ms</td>
                  <td>{t.maximoMs} ms</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {estado.venceEn && <p className="medicion__vence">Esta compilación funciona hasta el {fechaHoraCorta(estado.venceEn)}.</p>}
      </div>
    </Seccion>
  );
}
