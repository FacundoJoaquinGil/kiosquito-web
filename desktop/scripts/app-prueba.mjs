/**
 * Piezas comunes de las pruebas de resistencia (etapa 11): abrir la aplicación real con una carpeta
 * de datos propia, hablarle por CDP, cortarla de golpe y revisar la base desde un proceso aparte.
 */
import { spawn, spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
export const electron = require('electron');
export const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Variante clásica (Electron 22, como el instalador para Windows 7): el runtime y una copia de dist/
 * dentro de runtimes/clasico, para que el proceso principal cargue su better-sqlite3 9.6.
 */
export async function prepararClasico() {
  const { carpetaClasica, prepararRuntimeClasico } = await import('./runtime-clasico.mjs');
  const ejecutable = prepararRuntimeClasico();
  const carpetaApp = join(carpetaClasica, '.tmp', 'app-prueba');
  rmSync(carpetaApp, { recursive: true, force: true });
  mkdirSync(carpetaApp, { recursive: true });
  cpSync(join(raiz, 'dist'), join(carpetaApp, 'dist'), { recursive: true });
  writeFileSync(join(carpetaApp, 'package.json'), JSON.stringify({ name: 'kiosquito-prueba', main: 'dist/main/index.cjs' }));
  return { ejecutable, carpetaApp };
}

/**
 * Abre Kiosquito (compilación de medición: funciona sin licencia) en su propio grupo de procesos.
 * `cortar()` mata todo el grupo con SIGKILL, como un corte de luz para el programa.
 * Con `variante` de prepararClasico() abre la clásica.
 */
export async function abrirApp({ datos, pendrive, puerto, variante = null }) {
  const app = spawn(variante?.ejecutable ?? electron, [variante?.carpetaApp ?? raiz, `--remote-debugging-port=${puerto}`, '--no-sandbox'], {
    env: { ...process.env, KIOSQUITO_DATOS: datos, KIOSQUITO_E2E_CARPETA: pendrive, KIOSQUITO_URL_DEV: undefined },
    stdio: 'ignore',
    detached: true,
  });
  let pagina;
  for (let n = 0; n < 60 && !pagina; n++) {
    await esperar(500);
    try {
      pagina = (await (await fetch(`http://127.0.0.1:${puerto}/json`)).json()).find((p) => p.type === 'page');
    } catch {
      // Todavía no abrió.
    }
  }
  if (!pagina) {
    process.kill(-app.pid, 'SIGKILL');
    throw new Error('La aplicación no abrió');
  }
  const ws = new WebSocket(pagina.webSocketDebuggerUrl);
  await new Promise((r, x) => {
    ws.onopen = r;
    ws.onerror = () => x(new Error('Sin conexión con la ventana'));
  });
  let id = 0;
  const pendientes = new Map();
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    pendientes.get(m.id)?.(m);
    pendientes.delete(m.id);
  };
  ws.onclose = () => pendientes.forEach((r) => r({ cortado: true }));
  const enviar = (method, params = {}) =>
    new Promise((r) => {
      const actual = ++id;
      pendientes.set(actual, r);
      try {
        ws.send(JSON.stringify({ id: actual, method, params }));
      } catch {
        r({ cortado: true });
      }
    });
  const evaluar = async (expresion) => {
    const m = await enviar('Runtime.evaluate', { expression: expresion, awaitPromise: true, returnByValue: true });
    return m.cortado ? { cortado: true } : m.result?.result?.value;
  };
  for (let n = 0; n < 40 && !(await evaluar('Boolean(window.kiosquito)')); n++) await esperar(250);
  const ipc = async (llamada) => {
    const r = await evaluar(`window.kiosquito.${llamada}`);
    if (!r?.ok) throw new Error(`${llamada}: ${JSON.stringify(r?.error ?? r)}`);
    return r.datos;
  };
  const captura = async (ruta) => {
    const m = await enviar('Page.captureScreenshot', { format: 'png' });
    if (m.result) writeFileSync(ruta, Buffer.from(m.result.data, 'base64'));
  };
  const cortar = async () => {
    try {
      process.kill(-app.pid, 'SIGKILL');
    } catch {
      // Ya había terminado.
    }
    await new Promise((r) => (app.exitCode !== null || app.signalCode ? r() : app.once('exit', r)));
    ws.close();
    await esperar(300);
  };
  await ipc('licencia.estado()');
  return { enviar, evaluar, ipc, captura, cortar };
}

/** Prepara un comercio con productos y la caja abierta; deja la sesión del propietario iniciada. */
export async function prepararComercio(k, { contrasena, productos = 300, pendrive = false }) {
  await k.ipc(
    `comercio.configurar({ comercio: { nombre: 'Kiosco Pruebas', propietario: 'Ana', cuit: '', direccion: '', telefono: '' }, contrasenaPropietario: '${contrasena}', contrasenaEmpleado: '1234' })`,
  );
  await k.ipc(`medicion.cargarProductos({ cantidad: ${productos} })`);
  await k.ipc("caja.abrir({ montoInicialCentavos: 100000, nota: '' })");
  if (pendrive) {
    await k.ipc("respaldos.configurar({ contrasena: 'pruebas-de-copias-2026' })");
    await k.ipc('respaldos.elegirCarpeta()');
  }
  // La pantalla se configuró por IPC: se recarga para que muestre el comercio ya listo.
  await k.evaluar('location.reload()');
  await esperar(1500);
  for (let n = 0; n < 40 && !(await k.evaluar('Boolean(window.kiosquito)')); n++) await esperar(250);
  return (await k.ipc('productos.listar()')).filter((p) => p.unidadVenta !== 'KG');
}

let secuencia = 0;
/** Una venta de 1 a 3 productos, con la clave y el total como los arma la pantalla. */
export function venta(productos) {
  secuencia++;
  const elegidos = new Map();
  for (let n = 0; n <= secuencia % 3; n++) {
    const p = productos[(secuencia * 7 + n * 13) % productos.length];
    elegidos.set(p.id, p);
  }
  const items = [...elegidos.values()].map((p) => ({ productoId: p.id, cantidadMilesimas: 1000 }));
  const total = [...elegidos.values()].reduce((suma, p) => suma + p.precioCentavos, 0);
  const datos = { claveIdempotencia: `prueba-${process.pid}-${secuencia}`, items, metodoPago: 'TARJETA', pagaConCentavos: null, totalEsperadoCentavos: total };
  return `window.kiosquito.ventas.registrar(${JSON.stringify(datos)})`;
}

const REVISOR = `
const Database = require(process.argv[3]);
const db = new Database(process.argv[2]);
const todo = (sql) => db.prepare(sql).all();
const uno = (sql) => db.prepare(sql).get();
const r = {};
r.integridad = todo('PRAGMA integrity_check').map((f) => f.integrity_check).join(',');
r.foraneas = todo('PRAGMA foreign_key_check').length;
const ventas = todo('SELECT id, numero FROM ventas ORDER BY numero');
r.huecos = ventas.filter((v, i) => v.numero !== i + 1).length;
r.totalesMal = uno('SELECT COUNT(*) AS n FROM ventas v WHERE v.total_centavos <> (SELECT COALESCE(SUM(subtotal_centavos), 0) FROM items_venta WHERE venta_id = v.id)').n;
r.itemsSinMovimiento = uno("SELECT COUNT(*) AS n FROM items_venta i WHERE NOT EXISTS (SELECT 1 FROM movimientos_stock m WHERE m.venta_id = i.venta_id AND m.producto_id = i.producto_id AND m.tipo = 'VENTA')").n;
r.cadenaMal = uno('SELECT COUNT(*) AS n FROM movimientos_stock WHERE stock_resultante <> stock_anterior + cantidad').n;
r.encadenadoMal = uno('SELECT COUNT(*) AS n FROM (SELECT stock_anterior, LAG(stock_resultante) OVER (PARTITION BY producto_id ORDER BY id) AS previo FROM movimientos_stock) WHERE previo IS NOT NULL AND previo <> stock_anterior').n;
r.stockMal = uno('SELECT COUNT(*) AS n FROM productos p WHERE p.stock <> COALESCE((SELECT stock_resultante FROM movimientos_stock WHERE producto_id = p.id ORDER BY id DESC LIMIT 1), p.stock)').n;
r.productos = uno('SELECT COUNT(*) AS n FROM productos').n;
r.ventas = ventas.map((v) => v.id);
process.stdout.write(JSON.stringify(r));
`;

/** Revisa la base con un proceso aparte (la app cerrada): integridad y que nada quedó a medias. */
export function revisarBase(rutaBase) {
  const guion = join(tmpdir(), `kiosquito-revisor-${process.pid}.cjs`);
  writeFileSync(guion, REVISOR);
  try {
    const salida = spawnSync(electron, [guion, rutaBase, require.resolve('better-sqlite3')], {
      env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
      encoding: 'utf8',
    });
    if (salida.status !== 0) throw new Error(`No se pudo revisar la base: ${salida.stderr}`);
    const r = JSON.parse(salida.stdout);
    r.problemas = [
      r.integridad !== 'ok' && `integridad: ${r.integridad}`,
      r.foraneas > 0 && `${r.foraneas} claves foráneas rotas`,
      r.huecos > 0 && 'números de venta con huecos',
      r.totalesMal > 0 && `${r.totalesMal} ventas que no suman sus ítems`,
      r.itemsSinMovimiento > 0 && `${r.itemsSinMovimiento} ítems sin movimiento de stock`,
      r.cadenaMal + r.encadenadoMal + r.stockMal > 0 && `stock inconsistente (${r.cadenaMal}/${r.encadenadoMal}/${r.stockMal})`,
    ].filter(Boolean);
    return r;
  } finally {
    rmSync(guion, { force: true });
  }
}
