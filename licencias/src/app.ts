/**
 * Rutas HTTP.
 *   /api/v1/*    → la app de escritorio (activar, prueba, revisar) y la futura tienda (emitir).
 *   /admin       → panel de administración (página estática) y su API (/admin/api/*).
 */
import { timingSafeEqual } from 'crypto';
import path from 'path';

import express, { type NextFunction, type Request, type Response } from 'express';

import { RAIZ } from './db.js';
import { ErrorLicencias, errores } from './errores.js';
import { LimitePedidos } from './limite.js';
import type { AccesoPanel } from './panel-auth.js';
import type { ServicioLicencias } from './servicio.js';

export interface Dependencias {
  servicio: ServicioLicencias;
  panel: AccesoPanel;
  tokenEmision: string | null;
  confiarEnProxy?: boolean;
  /** Carpeta servida en /actualizaciones (manifiestos firmados e instaladores). */
  carpetaActualizaciones?: string | null;
  registrar?: (mensaje: string, error?: unknown) => void;
}

type Manejador = (req: Request, res: Response) => Promise<unknown>;

const envolver =
  (manejador: Manejador) =>
  (req: Request, res: Response, next: NextFunction): void => {
    manejador(req, res).then((datos) => {
      if (!res.headersSent) res.json(datos);
    }, next);
  };

function mismoToken(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export function crearApp(dependencias: Dependencias): express.Express {
  const { servicio, panel } = dependencias;
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', dependencias.confiarEnProxy ? 1 : false);

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
    );
    next();
  });
  app.use(express.json({ limit: '16kb' }));

  // La app hace pocas llamadas (activar una vez, revisar cada tantas horas): 30 cada 10 minutos por IP sobra.
  const limitePublico = new LimitePedidos(30, 10 * 60_000);
  const publico = express.Router();
  publico.use((req, _res, next) => (limitePublico.permitir(req.ip ?? '') ? next() : next(errores.intentos())));
  publico.get('/salud', (_req, res) => {
    res.json({ estado: 'ok', ahora: new Date().toISOString() });
  });
  publico.post('/activar', envolver((req) => servicio.activar(req.body)));
  publico.post('/prueba', envolver((req) => servicio.iniciarPrueba(req.body)));
  publico.post('/revisar', envolver((req) => servicio.revisar(req.body)));
  // Emisión por API (para la tienda en línea, más adelante). Apagada si no hay TOKEN_EMISION.
  publico.post(
    '/emitir',
    envolver(async (req) => {
      const token = (req.headers.authorization ?? '').replace(/^Bearer /, '');
      if (!dependencias.tokenEmision || !mismoToken(token, dependencias.tokenEmision)) throw errores.noAutorizado();
      return servicio.emitir(req.body, 'API', 'tienda');
    }),
  );
  app.use('/api/v1', publico);

  const admin = express.Router();
  admin.post(
    '/ingresar',
    envolver(async (req) => ({ token: await panel.ingresar(req.body?.usuario, req.body?.contrasena, req.ip ?? '') })),
  );
  admin.use((req, res, next) => {
    panel.verificar(req.headers.authorization).then((usuario) => {
      res.locals.usuario = usuario;
      next();
    }, next);
  });
  const usuario = (res: Response) => String(res.locals.usuario);
  const texto = (valor: unknown) => (typeof valor === 'string' ? valor : undefined);
  admin.get('/licencias', envolver((req) => servicio.licencias(undefined, texto(req.query.buscar))));
  admin.post('/licencias', envolver((req, res) => servicio.emitir(req.body, 'PANEL', usuario(res))));
  admin.post(
    '/licencias/:id/revocar',
    envolver((req, res) => servicio.revocar(String(req.params.id), String(req.body?.motivo ?? ''), usuario(res))),
  );
  admin.get('/pruebas', envolver((req) => servicio.pruebas(texto(req.query.buscar))));
  admin.post('/pruebas/:id/extender', envolver((req, res) => servicio.extenderPrueba(String(req.params.id), usuario(res))));
  admin.get('/eventos', envolver(() => servicio.eventos()));
  app.use('/admin/api', admin);

  app.use('/admin', express.static(path.join(RAIZ, 'panel'), { index: 'index.html', maxAge: 0 }));

  // Actualizaciones: archivos estáticos. La seguridad no depende de este servidor: la app solo
  // acepta manifiestos firmados con la clave de actualizaciones, que no vive acá.
  if (dependencias.carpetaActualizaciones) {
    app.use(
      '/actualizaciones',
      express.static(dependencias.carpetaActualizaciones, { index: false, dotfiles: 'deny', fallthrough: true }),
    );
  }

  app.use((_req, res) => {
    res.status(404).json({ error: { codigo: 'NO_ENCONTRADO', mensaje: 'No existe.' } });
  });
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (error instanceof ErrorLicencias) {
      res.status(error.estado).json({ error: { codigo: error.codigo, mensaje: error.message } });
      return;
    }
    if ((error as { type?: string } | null)?.type === 'entity.parse.failed' || (error as { type?: string } | null)?.type === 'entity.too.large') {
      res.status(400).json({ error: { codigo: 'ENTRADA_INVALIDA', mensaje: 'Los datos enviados no son válidos.' } });
      return;
    }
    dependencias.registrar?.('Error no controlado', error);
    res.status(500).json({ error: { codigo: 'ERROR_INTERNO', mensaje: 'Error interno del servidor de licencias.' } });
  });
  return app;
}
