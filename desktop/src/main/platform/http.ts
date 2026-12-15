/**
 * Pedidos HTTPS al servidor de licencias con la red de Chromium (electron.net): respeta el proxy
 * configurado en Windows, que es lo habitual en redes de oficinas. Corre igual en Electron 22,
 * que no trae fetch en el proceso principal.
 */
import fs from 'fs';

import { net } from 'electron';

import type { TransporteDescargas } from '../modules/actualizaciones/servicio';
import type { RespuestaHttp, TransporteLicencias } from '../modules/licencia/servicio';

function leerJson(texto: string): unknown {
  try {
    return JSON.parse(texto);
  } catch {
    return null;
  }
}

export function transporteElectron(base: string, tiempoMs = 20_000): TransporteLicencias {
  return {
    post: (ruta, cuerpo) =>
      new Promise<RespuestaHttp>((resolver, rechazar) => {
        const pedido = net.request({ method: 'POST', url: `${base.replace(/\/$/, '')}${ruta}` });
        const reloj = setTimeout(() => {
          pedido.abort();
          rechazar(new Error('Tiempo de espera agotado'));
        }, tiempoMs);
        pedido.setHeader('Content-Type', 'application/json');
        pedido.on('response', (respuesta) => {
          const partes: Buffer[] = [];
          respuesta.on('data', (parte) => partes.push(Buffer.from(parte)));
          respuesta.on('end', () => {
            clearTimeout(reloj);
            resolver({ estado: respuesta.statusCode, datos: leerJson(Buffer.concat(partes).toString('utf8')) });
          });
          respuesta.on('error', (error: Error) => {
            clearTimeout(reloj);
            rechazar(error);
          });
        });
        pedido.on('error', (error) => {
          clearTimeout(reloj);
          rechazar(error);
        });
        pedido.end(JSON.stringify(cuerpo));
      }),
  };
}

/** Consultas y descargas de actualizaciones. La descarga se escribe de a partes, sin cargarla en memoria. */
export function transporteDescargas(tiempoConsultaMs = 20_000, tiempoSinDatosMs = 60_000): TransporteDescargas {
  return {
    obtener: (url) =>
      new Promise((resolver, rechazar) => {
        const pedido = net.request({ method: 'GET', url, cache: 'no-cache' });
        const reloj = setTimeout(() => {
          pedido.abort();
          rechazar(new Error('Tiempo de espera agotado'));
        }, tiempoConsultaMs);
        pedido.on('response', (respuesta) => {
          const partes: Buffer[] = [];
          respuesta.on('data', (parte) => partes.push(Buffer.from(parte)));
          respuesta.on('end', () => {
            clearTimeout(reloj);
            resolver({ estado: respuesta.statusCode, datos: leerJson(Buffer.concat(partes).toString('utf8')) });
          });
          respuesta.on('error', (error: Error) => {
            clearTimeout(reloj);
            rechazar(error);
          });
        });
        pedido.on('error', (error) => {
          clearTimeout(reloj);
          rechazar(error);
        });
        pedido.end();
      }),
    descargar: (url, destino, alProgreso) =>
      new Promise<void>((resolver, rechazar) => {
        const salida = fs.createWriteStream(destino);
        const pedido = net.request({ method: 'GET', url, cache: 'no-cache' });
        let recibidos = 0;
        let reloj: NodeJS.Timeout;
        const fallar = (error: Error) => {
          clearTimeout(reloj);
          pedido.abort();
          salida.destroy();
          rechazar(error);
        };
        // Se corta solo si pasa un minuto sin recibir nada (las conexiones lentas igual terminan).
        const vigilar = () => {
          clearTimeout(reloj);
          reloj = setTimeout(() => fallar(new Error('La descarga se detuvo')), tiempoSinDatosMs);
        };
        vigilar();
        pedido.on('response', (respuesta) => {
          if (respuesta.statusCode !== 200) {
            fallar(new Error(`El servidor respondió ${respuesta.statusCode}`));
            return;
          }
          respuesta.on('data', (parte) => {
            vigilar();
            recibidos += parte.length;
            alProgreso(recibidos);
            // El disco escribe más rápido de lo que llega por la red: no hace falta frenar la respuesta.
            salida.write(Buffer.from(parte));
          });
          respuesta.on('end', () => {
            clearTimeout(reloj);
            salida.end(() => {
              const descriptor = fs.openSync(destino, 'r+');
              try {
                fs.fsyncSync(descriptor);
              } finally {
                fs.closeSync(descriptor);
              }
              resolver();
            });
          });
          respuesta.on('error', (error: Error) => fallar(error));
        });
        pedido.on('error', (error) => fallar(error));
        pedido.end();
      }),
  };
}
