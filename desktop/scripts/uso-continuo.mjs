/**
 * Uso continuo (etapa 11): maneja la interfaz real durante N minutos como un mostrador y anota la
 * memoria y los tiempos cada minuto. Sirve para encontrar pérdidas de memoria y lentitud que solo
 * aparecen después de horas.
 *
 *   KIOSQUITO_MEDICION=1 npm run build
 *   xvfb-run -a node scripts/uso-continuo.mjs --minutos 30 [--productos 10000] [--clasico]
 *
 * Cada vuelta: busca y escanea de 1 a 3 productos por código, cobra con F2 + Enter y, cada tanto,
 * recorre otras pantallas. Cada 50 ventas hace una devolución y cada 150, una copia de seguridad.
 * Resultado: .tmp/uso-continuo.csv y un resumen con la memoria del principio, del final y la máxima.
 */
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync, appendFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const argumento = (nombre, defecto) => {
  const i = process.argv.indexOf(nombre);
  return i >= 0 ? process.argv[i + 1] : defecto;
};
const minutos = Number(argumento('--minutos', '30'));
const cantidadProductos = Number(argumento('--productos', '10000'));
const clasico = process.argv.includes('--clasico');
const PUERTO = 9355;
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

let ejecutable = require('electron');
let carpetaApp = raiz;
if (clasico) {
  const { prepararClasico } = await import('./app-prueba.mjs');
  ({ ejecutable, carpetaApp } = await prepararClasico());
}

const datos = mkdtempSync(join(tmpdir(), 'kiosquito-uso-'));
const pendrive = mkdtempSync(join(tmpdir(), 'kiosquito-uso-pendrive-'));
const salida = join(raiz, '.tmp', 'uso-continuo.csv');
mkdirSync(dirname(salida), { recursive: true });
writeFileSync(salida, 'minuto,ventas,memoria_total_mb,principal_mb,ventana_mb,gpu_mb,venta_prom_ms,venta_p95_ms,busqueda_prom_ms,busqueda_p95_ms\n');

const app = spawn(ejecutable, [carpetaApp, `--remote-debugging-port=${PUERTO}`, '--no-sandbox'], {
  env: { ...process.env, KIOSQUITO_DATOS: datos, KIOSQUITO_E2E_CARPETA: pendrive, KIOSQUITO_URL_DEV: undefined },
  stdio: 'ignore',
});

async function conectar() {
  for (let i = 0; i < 60; i++) {
    try {
      const pagina = (await (await fetch(`http://127.0.0.1:${PUERTO}/json`)).json()).find((p) => p.type === 'page');
      if (pagina) return pagina;
    } catch {
      // Todavía no abrió.
    }
    await esperar(500);
  }
  throw new Error('La aplicación no abrió');
}

function clienteCdp(url) {
  const ws = new WebSocket(url);
  let id = 0;
  const pendientes = new Map();
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pendientes.has(m.id)) {
      pendientes.get(m.id)(m);
      pendientes.delete(m.id);
    }
  };
  const listo = new Promise((r, x) => {
    ws.onopen = r;
    ws.onerror = () => x(new Error('Sin conexión con la ventana'));
  });
  const enviar = async (method, params = {}) => {
    await listo;
    const actual = ++id;
    ws.send(JSON.stringify({ id: actual, method, params }));
    return Promise.race([new Promise((r) => pendientes.set(actual, r)), esperar(30_000).then(() => ({ vencido: method }))]);
  };
  const evaluar = async (expresion) =>
    (await enviar('Runtime.evaluate', { expression: expresion, awaitPromise: true, returnByValue: true })).result?.result?.value;
  return { enviar, evaluar, cerrar: () => ws.close() };
}

const cdp = clienteCdp((await conectar()).webSocketDebuggerUrl);
const ipc = async (llamada) => {
  const r = await cdp.evaluar(`window.kiosquito.${llamada}`);
  if (!r?.ok) throw new Error(`${llamada}: ${JSON.stringify(r?.error)}`);
  return r.datos;
};
const tecla = async (key, code = key, keyCode = 0) => {
  await cdp.enviar('Input.dispatchKeyEvent', { type: 'keyDown', key, code, windowsVirtualKeyCode: keyCode });
  await cdp.enviar('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: keyCode });
};
const texto = (t) => cdp.enviar('Input.insertText', { text: t });

for (let i = 0; i < 40 && !(await cdp.evaluar('Boolean(window.kiosquito)')); i++) await esperar(250);
const medicion = await ipc('medicion.estado()');
if (!medicion.activa) throw new Error('Hace falta la compilación de medición: KIOSQUITO_MEDICION=1 npm run build');

console.log(`Preparando: comercio, ${cantidadProductos} productos y caja abierta`);
await ipc('licencia.estado()');
await ipc(
  "comercio.configurar({ comercio: { nombre: 'Kiosco Uso Continuo', propietario: 'Ana', cuit: '', direccion: '', telefono: '' }, contrasenaPropietario: 'uso-continuo-2026', contrasenaEmpleado: '1234' })",
);
await ipc(`medicion.cargarProductos({ cantidad: ${cantidadProductos} })`);
await ipc("caja.abrir({ montoInicialCentavos: 2000000, nota: '' })");
await ipc("respaldos.configurar({ contrasena: 'uso-continuo-copias' })");
await ipc('respaldos.elegirCarpeta()');
await cdp.evaluar('location.reload()');
await esperar(3000);

const codigo = (n) => `779${String(1_000_000_000 + n).slice(-10)}`;
const pantallas = ['#/', '#/stock', '#/registro', '#/admin', '#/caja'];
let ventas = 0;
let errores = 0;
let ultimoAviso = '';
const inicio = Date.now();
let proximoMinuto = inicio + 60_000;
const muestras = [];

async function muestra(minuto) {
  const e = await ipc('medicion.estado()');
  const t = (nombre) => e.tiempos.find((x) => x.nombre === nombre) ?? { promedioMs: '', p95Ms: '' };
  const v = t('ventas:registrar');
  const b = t('interfaz:busqueda');
  const m = e.memoria;
  muestras.push({ minuto, total: m.totalMb, ventana: m.ventanaMb });
  appendFileSync(salida, [minuto, ventas, m.totalMb, m.principalMb, m.ventanaMb, m.gpuMb, v.promedioMs, v.p95Ms, b.promedioMs, b.p95Ms].join(',') + '\n');
  console.log(`  min ${minuto}: ${ventas} ventas · memoria ${m.totalMb} MB (ventana ${m.ventanaMb}) · venta p95 ${v.p95Ms} ms · búsqueda p95 ${b.p95Ms} ms`);
}

await muestra(0);
while (Date.now() - inicio < minutos * 60_000) {
  // Una venta por el mostrador: escanear 1 a 3 productos (nunca por kilo) y cobrar con F2 + Enter.
  await cdp.evaluar("location.hash !== '#/ventas' && (location.hash = '#/ventas')");
  await esperar(400);
  await cdp.evaluar("document.querySelector('input[placeholder^=\"Escaneá\"]')?.focus()");
  for (let k = 0; k <= ventas % 3; k++) {
    let n = (ventas * 37 + k * 101) % cantidadProductos;
    if (n % 12 === 0) n++;
    // Primero se tipea parte del nombre (búsqueda), después se escanea el código.
    await texto('Leche');
    await esperar(150);
    await cdp.evaluar("document.querySelector('input[placeholder^=\"Escaneá\"]')?.select()");
    await texto(codigo(n));
    await tecla('Enter', 'Enter', 13);
    await esperar(150);
  }
  await tecla('F2', 'F2', 113);
  await esperar(300);
  await tecla('Enter', 'Enter', 13);
  // El aviso «Venta #N registrada» cambia de número con cada venta confirmada.
  let registrada = false;
  for (let i = 0; i < 40 && !registrada; i++) {
    await esperar(100);
    const aviso = await cdp.evaluar("document.querySelector('.venta-registrada strong')?.innerText ?? ''");
    registrada = aviso !== '' && aviso !== ultimoAviso;
    if (registrada) ultimoAviso = aviso;
  }
  if (registrada) ventas++;
  else {
    if (errores === 0) {
      const c = await cdp.enviar('Page.captureScreenshot', { format: 'png' });
      if (c.result) writeFileSync(join(raiz, '.tmp', 'uso-continuo-error.png'), Buffer.from(c.result.data, 'base64'));
    }
    errores++;
    await tecla('Escape', 'Escape', 27);
  }

  if (ventas > 0 && ventas % 10 === 0) {
    for (const ruta of pantallas) {
      await cdp.evaluar(`location.hash = '${ruta}'`);
      await esperar(500);
    }
  }
  if (ventas > 0 && ventas % 50 === 0) {
    const ultima = (await ipc('ventas.listar({})')).ventas?.[0];
    if (ultima?.id) {
      await cdp
        .evaluar(
          `window.kiosquito.devoluciones.registrar({ tipo: 'CANCELACION', claveIdempotencia: 'uso-dev-${ventas}', ventaId: ${ultima.id}, motivo: 'Uso continuo', reintegroEntregado: true })`,
        )
        .catch(() => undefined);
    }
  }
  if (ventas > 0 && ventas % 150 === 0) await ipc('respaldos.crear()').catch(() => undefined);

  if (Date.now() >= proximoMinuto) {
    await muestra(Math.round((Date.now() - inicio) / 60_000));
    proximoMinuto += 60_000;
  }
}
await muestra(Math.round((Date.now() - inicio) / 60_000));

await cdp.evaluar("location.hash = '#/configuracion'");
await esperar(1500);
await cdp.evaluar("document.querySelector('section[aria-label=Medición]')?.scrollIntoView({ block: 'start' })");
await esperar(800);
const captura = await cdp.enviar('Page.captureScreenshot', { format: 'png' });
if (captura.result) writeFileSync(join(raiz, '.tmp', 'uso-continuo-medicion.png'), Buffer.from(captura.result.data, 'base64'));

const primera = muestras[1] ?? muestras[0];
const ultima = muestras.at(-1);
const maxima = Math.max(...muestras.map((m) => m.total));
console.log(
  `\nUso continuo: ${minutos} min · ${ventas} ventas por la interfaz (${errores} sin confirmar) · memoria al minuto 1: ${primera.total} MB, al final: ${ultima.total} MB, máxima: ${maxima} MB`,
);
console.log(`Detalle: ${salida}`);

cdp.cerrar();
app.kill();
await esperar(1000);
rmSync(datos, { recursive: true, force: true });
rmSync(pendrive, { recursive: true, force: true });
process.exit(errores > ventas * 0.05 ? 1 : 0);
