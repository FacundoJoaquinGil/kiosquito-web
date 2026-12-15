/**
 * Pedidos HTTPS al servidor de licencias con la red de Chromium (electron.net): respeta el proxy
 * configurado en Windows, que es lo habitual en redes de oficinas. Corre igual en Electron 22,
 * que no trae fetch en el proceso principal.
 */
import { net } from 'electron';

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
