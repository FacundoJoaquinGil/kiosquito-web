/** Arranque del servidor de licencias: configuración, migraciones y HTTP. */
import { crearApp } from './app.js';
import { leerConfiguracion } from './config.js';
import { crearPool, migrar } from './db.js';
import { Firmante } from './firmas.js';
import { AccesoPanel } from './panel-auth.js';
import { ServicioLicencias } from './servicio.js';

const configuracion = leerConfiguracion();
const pool = crearPool(configuracion.baseDeDatos);
const aplicadas = await migrar(pool);
if (aplicadas.length > 0) console.log(`Migraciones aplicadas: ${aplicadas.join(', ')}`);

const firmante = new Firmante(configuracion.clavePrivada);
const app = crearApp({
  servicio: new ServicioLicencias(pool, firmante),
  panel: new AccesoPanel(pool, configuracion.secretoPanel),
  tokenEmision: configuracion.tokenEmision,
  confiarEnProxy: configuracion.confiarEnProxy,
  carpetaActualizaciones: configuracion.carpetaActualizaciones,
  registrar: (mensaje, error) => console.error(mensaje, error),
});

const servidor = app.listen(configuracion.puerto, () => {
  console.log(`Servidor de licencias en el puerto ${configuracion.puerto} · clave ${firmante.kid}`);
});

const cerrar = () => {
  servidor.close(() => void pool.end().then(() => process.exit(0)));
};
process.on('SIGTERM', cerrar);
process.on('SIGINT', cerrar);
