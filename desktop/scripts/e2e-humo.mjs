/**
 * Prueba de punta a punta de la base técnica (requiere pantalla; en Linux, usar xvfb-run).
 *
 *   npm run build && node scripts/e2e-humo.mjs [ruta-del-ejecutable-electron]
 *
 * Abre la aplicación compilada dos veces con una carpeta de datos temporal:
 *   1. Primera apertura: completa el asistente inicial, recorre todas las pantallas,
 *      cierra sesión, ingresa como empleado (comprueba menú, rutas e IPC directo rechazados)
 *      y recupera el acceso del propietario con el código. Guarda capturas en .tmp/pantallas/.
 *   2. Se cierra la ventana normalmente; la segunda apertura debe pedir ingresar e
 *      informar cierre normal.
 */
import { spawn, spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { cpSync, mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const clasico = process.argv.includes('--clasico');
/** Con --demo (después de `npm run build:demo`) también recorre interacciones con datos. */
const demo = process.argv.includes('--demo');
const carpetaCapturas = join(raiz, '.tmp', demo ? 'pantallas-demo' : 'pantallas');

/**
 * Con --clasico se usa Electron 22 y una copia de dist/ dentro de runtimes/clasico,
 * para que el proceso principal cargue better-sqlite3 9.6 como en el instalador clásico.
 */
let ejecutable = require('electron');
let carpetaApp = raiz;
if (clasico) {
  const { carpetaClasica, prepararRuntimeClasico } = await import('./runtime-clasico.mjs');
  ejecutable = prepararRuntimeClasico();
  carpetaApp = join(carpetaClasica, '.tmp', 'app');
  rmSync(carpetaApp, { recursive: true, force: true });
  mkdirSync(carpetaApp, { recursive: true });
  cpSync(join(raiz, 'dist'), join(carpetaApp, 'dist'), { recursive: true });
  writeFileSync(join(carpetaApp, 'package.json'), JSON.stringify({ name: 'kiosquito-e2e', main: 'dist/main/index.cjs' }));
}
const datos = mkdtempSync(join(tmpdir(), 'kiosquito-e2e-'));
/** Hace de pendrive: el diálogo de Windows no se puede manejar desde la prueba (ver elegirCarpeta en el proceso principal). */
const pendrive = mkdtempSync(join(tmpdir(), 'kiosquito-e2e-pendrive-'));
const PUERTO = 9333;

/* ------------------------- servidor de licencias real ------------------------- */
// PostgreSQL temporal + licencias/dist/servidor.js firmando con la clave de DESARROLLO
// (tests/fijas), la única en la que confía la app sin empaquetar.
const carpetaLicencias = join(raiz, '..', 'licencias');
const { iniciarPostgres } = await import(join(carpetaLicencias, 'scripts', 'postgres-temporal.mjs'));
const postgres = await iniciarPostgres();
const PUERTO_LICENCIAS = 9344;
const URL_LICENCIAS = `http://127.0.0.1:${PUERTO_LICENCIAS}`;
const ADMIN = { usuario: 'e2e', contrasena: 'panel-e2e-2026-largo' };
const TOKEN_EMISION = randomBytes(32).toString('base64url');
// Actualizaciones publicadas (etapa 10): un "instalador" falso de la versión 9.9.9 firmado con la
// clave de DESARROLLO de actualizaciones. En Linux no se ejecuta: la app deja una marca (KIOSQUITO_SIN_INSTALAR).
const carpetaActualizaciones = mkdtempSync(join(tmpdir(), 'kiosquito-e2e-act-'));
const VARIANTE = clasico ? 'clasico' : 'moderno';
const instaladorFalso = Buffer.concat([Buffer.from('MZ'), randomBytes(400_000)]);
const ARCHIVO_ACTUALIZACION = `Kiosquito-9.9.9-${VARIANTE}-${process.arch}.exe`;
writeFileSync(join(carpetaActualizaciones, ARCHIVO_ACTUALIZACION), instaladorFalso);
{
  const { cargarClavePrivada, firmar } = await import('./firmar.mjs');
  const clave = cargarClavePrivada(readFileSync(join(raiz, 'tests', 'fijas', 'actualizaciones-desarrollo.pem'), 'utf8'));
  const manifiesto = firmar(
    {
      tipo: 'ACTUALIZACION',
      version: '9.9.9',
      variante: VARIANTE,
      arch: process.arch,
      archivo: ARCHIVO_ACTUALIZACION,
      tamano: instaladorFalso.length,
      sha512: createHash('sha512').update(instaladorFalso).digest('base64'),
      notas: 'Versión de prueba de punta a punta.\nMejoras en la caja.',
      publicada: new Date().toISOString(),
    },
    clave,
  );
  writeFileSync(join(carpetaActualizaciones, `${VARIANTE}-${process.arch}.json`), JSON.stringify({ manifiesto }));
}

const entornoLicencias = {
  ...process.env,
  PORT: String(PUERTO_LICENCIAS),
  DATABASE_URL: postgres.url,
  CLAVE_PRIVADA: Buffer.from(readFileSync(join(raiz, 'tests', 'fijas', 'licencias-desarrollo.pem'))).toString('base64'),
  SECRETO_PANEL: randomBytes(32).toString('base64url'),
  TOKEN_EMISION,
  CARPETA_ACTUALIZACIONES: carpetaActualizaciones,
};
const crearAdmin = spawnSync(process.execPath, ['--import', 'tsx', 'scripts/admin.ts', 'crear', ADMIN.usuario], {
  cwd: carpetaLicencias,
  env: { ...entornoLicencias, CONTRASENA_ADMIN: ADMIN.contrasena },
  encoding: 'utf8',
});
if (crearAdmin.status !== 0) throw new Error(`No se pudo crear el administrador: ${crearAdmin.stderr}`);
const servidorLicencias = spawn(process.execPath, ['dist/servidor.js'], { cwd: carpetaLicencias, env: entornoLicencias, stdio: 'inherit' });
for (let i = 0; i < 40; i++) {
  if (await fetch(`${URL_LICENCIAS}/api/v1/salud`).then((r) => r.ok, () => false)) break;
  await new Promise((r) => setTimeout(r, 250));
}
async function apiLicencias(ruta, cuerpo, token) {
  const respuesta = await fetch(URL_LICENCIAS + ruta, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(cuerpo),
  });
  return respuesta.json();
}
/** Licencia "comprada" que el propietario activa desde Ajustes durante la prueba. */
const licenciaComprada = await apiLicencias('/api/v1/emitir', { email: 'maria@kiosco-el-sol.com', nombre: 'Kiosco El Sol' }, TOKEN_EMISION);
if (!licenciaComprada.clave) throw new Error(`No se pudo emitir la licencia de prueba: ${JSON.stringify(licenciaComprada)}`);
/** Clave de recuperación de las copias que se "imprimió" en la primera apertura. */
let claveCopias = null;

const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

async function conectar() {
  for (let intento = 0; intento < 60; intento++) {
    try {
      const paginas = await (await fetch(`http://127.0.0.1:${PUERTO}/json`)).json();
      const pagina = paginas.find((p) => p.type === 'page');
      if (pagina) return pagina;
    } catch {
      // Todavía no levantó.
    }
    await esperar(500);
  }
  throw new Error('La aplicación no abrió una ventana en 30 segundos');
}

function clienteCdp(url) {
  const ws = new WebSocket(url);
  let id = 0;
  const pendientes = new Map();
  ws.onmessage = (evento) => {
    const mensaje = JSON.parse(evento.data);
    if (mensaje.id && pendientes.has(mensaje.id)) {
      pendientes.get(mensaje.id)(mensaje);
      pendientes.delete(mensaje.id);
    }
  };
  const listo = new Promise((resolve, reject) => {
    ws.onopen = resolve;
    ws.onerror = () => reject(new Error('No se pudo conectar con la ventana'));
  });
  ws.onclose = () => {
    for (const responder of pendientes.values()) responder({ cerrado: true });
    pendientes.clear();
  };
  const enviar = async (method, params = {}) => {
    await listo;
    const actual = ++id;
    ws.send(JSON.stringify({ id: actual, method, params }));
    return Promise.race([
      new Promise((resolve) => pendientes.set(actual, resolve)),
      esperar(8000).then(() => ({ vencido: method })),
    ]);
  };
  const evaluar = async (expression) =>
    (await enviar('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result?.result?.value;
  return { enviar, evaluar, cerrar: () => ws.close() };
}

/**
 * @param modo true: recorrido completo con capturas; false: solo abrir y leer;
 *             'restaurar': ingresar y restaurar la copia del pendrive; 'restaurada': ingresar y leer los datos.
 */
async function abrirYLeer(capturar, textoInicial) {
  const modo = capturar;
  capturar = capturar === true;
  const app = spawn(ejecutable, [carpetaApp, `--remote-debugging-port=${PUERTO}`, '--no-sandbox'], {
    env: {
      ...process.env,
      KIOSQUITO_DATOS: datos,
      KIOSQUITO_URL_DEV: undefined,
      KIOSQUITO_E2E_CARPETA: pendrive,
      KIOSQUITO_E2E_ARCHIVO: pendrive,
      KIOSQUITO_SIN_REINICIO: '1',
      KIOSQUITO_URL_LICENCIAS: URL_LICENCIAS,
      KIOSQUITO_HUELLA: 'pc-e2e',
      KIOSQUITO_SIN_INSTALAR: '1',
    },
    stdio: 'inherit',
  });
  const termino = new Promise((resolve) => app.on('exit', resolve));
  try {
    const pagina = await conectar();
    const cdp = clienteCdp(pagina.webSocketDebuggerUrl);

    const esperarTexto = async (buscado) => {
      let texto = '';
      for (let intento = 0; intento < 40 && !texto.includes(buscado); intento++) {
        await esperar(250);
        texto = (await cdp.evaluar('document.body.innerText')) ?? '';
      }
      return texto;
    };

    const texto = await esperarTexto(textoInicial);
    const pantallas = {};
    const ipcEmpleado = {};
    mkdirSync(carpetaCapturas, { recursive: true });
    const tomarCaptura = async (nombre) => {
      await esperar(300);
      const captura = await cdp.enviar('Page.captureScreenshot', { format: 'png' });
      if (captura.result) writeFileSync(join(carpetaCapturas, `${nombre}.png`), Buffer.from(captura.result.data, 'base64'));
    };
    const pasos = async (lista) => {
      for (const [nombre, accion, buscado] of lista) {
        await cdp.evaluar(`(async () => { ${AYUDAS_DOM} ${accion} })()`);
        const contenido = await esperarTexto(buscado);
        pantallas[nombre] = contenido.includes(buscado);
        await tomarCaptura(nombre);
      }
    };
    if (modo === 'actualizar') {
      await pasos(PASOS_ACTUALIZAR);
      cdp.cerrar();
      pantallas.cerroSola = await Promise.race([termino.then(() => true), esperar(15000).then(() => false)]);
      return { pantallas };
    }
    if (modo === 'restaurar') {
      // La clave impresa se escribe a mano: en minúsculas y con espacios en lugar de guiones.
      const clave = JSON.stringify(claveCopias.toLowerCase().replace(/-/g, ' '));
      await pasos(PASOS_RESTAURAR.map(([nombre, accion, buscado]) => [nombre, accion.replace('__CLAVE__', clave), buscado]));
      // La app se cierra sola para reiniciarse con la copia.
      cdp.cerrar();
      pantallas.cerroSola = await Promise.race([termino.then(() => true), esperar(15000).then(() => false)]);
      return { pantallas };
    }
    if (modo === 'restaurada') {
      await pasos(PASOS_INGRESO_PROPIETARIO);
      pantallas.productos = (await cdp.evaluar('window.kiosquito.productos.listar()'))?.datos?.map((p) => p.nombre);
      pantallas.respaldos = (await cdp.evaluar('window.kiosquito.respaldos.estado()'))?.datos;
      pantallas.licenciaTrasRestaurar = (await cdp.evaluar('window.kiosquito.licencia.estado()'))?.datos?.modo;
      // El administrador da de baja la licencia (por ejemplo, un contracargo) y el propietario revisa.
      const { token } = await fetch(`${URL_LICENCIAS}/admin/api/ingresar`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(ADMIN),
      }).then((r) => r.json());
      const lista = await fetch(`${URL_LICENCIAS}/admin/api/licencias`, { headers: { Authorization: `Bearer ${token}` } }).then((r) => r.json());
      await apiLicencias(`/admin/api/licencias/${lista[0].id}/revocar`, { motivo: 'Contracargo de prueba' }, token);
      await pasos(PASOS_BAJA);
      pantallas.ventaEnConsulta = await cdp.evaluar(
        "window.kiosquito.productos.crear({ nombre: 'En consulta', codigo: '', descripcion: '', categoriaId: null, unidadVenta: 'UNIDAD', precioCentavos: 100, stockMinimoMilesimas: null, stockInicialMilesimas: 0 })",
      );
      pantallas.listarEnConsulta = (await cdp.evaluar('window.kiosquito.productos.listar()'))?.ok;
    }
    if (capturar) {
      await tomarCaptura('activacion-inicio');
      await pasos(PASOS_ACTIVACION);
      await tomarCaptura('asistente-inicio');
      await pasos(PASOS_ASISTENTE);
      for (const [ruta, buscado] of PANTALLAS) {
        await cdp.evaluar(`location.hash = '#/${ruta}'`);
        const contenido = await esperarTexto(buscado);
        pantallas[ruta] = contenido.includes(buscado);
        await tomarCaptura(ruta);
      }
      if (demo) await pasos(PASOS_DEMO);
      else {
        await pasos(PASOS_STOCK);
        // La base guardó exactamente lo que se hizo en pantalla: 24 + 12 + ajuste a 30 − corrección de 2 = 28.
        const lista = await cdp.evaluar('window.kiosquito.productos.listar()');
        const alfajor = lista?.datos?.find((p) => p.nombre === 'Alfajor triple');
        pantallas.stockAlfajor = alfajor?.stockMilesimas;
        pantallas.categoriaAlfajor = alfajor?.categoria;
        await pasos(PASOS_CAJA.slice(0, 2));
        pantallas.avisoCajaOculto = await cdp.evaluar("!document.querySelector('.aviso-caja')");
        // Con un aviso arriba (licencia, demo), Ventas entra entera: sin barra y con Cobrar a la vista (etapa 11).
        pantallas.ventasEntra = await cdp.evaluar(
          "(() => { const c = document.querySelector('.content'); const b = [...document.querySelectorAll('button')].find((x) => x.textContent.includes('Cobrar')); return { ancho: innerWidth, desborda: c.scrollHeight - c.clientHeight, cobrar: b ? Math.round(b.getBoundingClientRect().bottom - innerHeight) : null, aviso: Boolean(document.querySelector('.aviso-licencia, .aviso-demo')) }; })()",
        );
        await pasos(PASOS_CAJA.slice(2));
        pantallas.focoCobro = await cdp.evaluar('document.body.dataset.focoCobro');
        const historial = await cdp.evaluar('window.kiosquito.caja.historial({})');
        pantallas.cierre = historial?.datos?.sesiones?.[0];
        pantallas.listaVentas = (await cdp.evaluar('window.kiosquito.ventas.listar({})'))?.datos?.ventas;
      }
      await pasos(PASOS_EMPLEADO);
      // Como empleado: el menú no ofrece pantallas del propietario y la ruta directa vuelve a Ventas.
      pantallas.menuEmpleado = await cdp.evaluar(
        "!document.querySelector('.sidebar').innerText.includes('Administración') && !document.querySelector('.settings-button')",
      );
      await cdp.evaluar("location.hash = '#/admin'");
      await esperar(600);
      pantallas.rutaAdminBloqueada = await cdp.evaluar("location.hash === '#/ventas'");
      // Y aunque alguien llame al IPC a mano desde la ventana, el proceso principal lo rechaza.
      ipcEmpleado.obtener = await cdp.evaluar('window.kiosquito.comercio.obtener()');
      ipcEmpleado.cambiar = await cdp.evaluar("window.kiosquito.acceso.cambiarContrasena({ rol: 'EMPLOYEE', nueva: '9999' })");
      ipcEmpleado.crearProducto = await cdp.evaluar(
        "window.kiosquito.productos.crear({ nombre: 'X', codigo: '', descripcion: '', categoriaId: null, unidadVenta: 'UNIDAD', precioCentavos: 100, stockMinimoMilesimas: null, stockInicialMilesimas: 0 })",
      );
      ipcEmpleado.ajustarStock = await cdp.evaluar(
        "window.kiosquito.stock.ajustar({ modo: 'CONTEO', productoId: 1, stockRealMilesimas: 0, nota: '' })",
      );
      ipcEmpleado.historialCaja = await cdp.evaluar('window.kiosquito.caja.historial({})');
      // Solo sin datos de demostración: ahí la venta #1 es de una caja ya cerrada (en la demo, de la caja abierta).
      if (!demo) {
        ipcEmpleado.cancelarVentaAnterior = await cdp.evaluar(
          "window.kiosquito.devoluciones.registrar({ tipo: 'CANCELACION', claveIdempotencia: 'e2e-empleado-anterior', ventaId: 1, motivo: 'x', reintegroEntregado: true })",
        );
      }
      ipcEmpleado.listarDevoluciones = await cdp.evaluar('window.kiosquito.devoluciones.listar({})');
      ipcEmpleado.crearCopia = await cdp.evaluar('window.kiosquito.respaldos.crear()');
      ipcEmpleado.restaurarCopia = await cdp.evaluar("window.kiosquito.respaldos.restaurar({ credencial: 'cualquiera' })");
      if (!demo) {
        await pasos(PASOS_CAJA_EMPLEADO);
        pantallas.cajaEmpleado = await cdp.evaluar("!document.body.innerText.includes('Historial de cierres')");
        pantallas.sinBotonesVentaAnterior = await cdp.evaluar("!document.querySelector('.detalle-venta__acciones')");
        await pasos(PASOS_STOCK_EMPLEADO);
        pantallas.stockEmpleado = await cdp.evaluar(
          "!document.querySelector('.stock-new-button') && ![...document.querySelectorAll('.detalle-acciones button')].some((b) => b.textContent === 'Ajustar stock' || b.textContent === 'Eliminar')",
        );
      }
      ipcEmpleado.reconfigurar = await cdp.evaluar(
        "window.kiosquito.comercio.configurar({ comercio: { nombre: 'X', propietario: 'Y', cuit: '', direccion: '', telefono: '' }, contrasenaPropietario: 'otra-clave-1', contrasenaEmpleado: '5555' })",
      );
      await pasos(PASOS_RECUPERACION);
      if (!demo) {
        await pasos(PASOS_REVISION);
        const hoy = await cdp.evaluar(
          "(() => { const d = new Date(); const t = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; return window.kiosquito.reportes.periodo({ desde: t, hasta: t }); })()",
        );
        pantallas.estadisticas = hoy?.datos;
        await pasos(PASOS_COPIAS);
        pantallas.avisoPrueba = await cdp.evaluar("document.querySelector('[data-prueba=aviso-licencia]')?.innerText ?? ''");
        await pasos(PASOS_LICENCIA_COMPRADA.map(([n, a, b]) => [n, a.replace('__CLAVE_LICENCIA__', licenciaComprada.clave.toLowerCase()), b]));
        pantallas.licenciaActiva = (await cdp.evaluar('window.kiosquito.licencia.estado()'))?.datos;
        pantallas.claveCopias = await cdp.evaluar('window.__claveCopias');
        pantallas.archivosPendrive = readdirSync(pendrive).filter((n) => n.endsWith('.kqb'));
        pantallas.copiaCifrada = pantallas.archivosPendrive.every((n) => !readFileSync(join(pendrive, n)).includes('Alfajor triple'));
        // Algo hecho después de la copia: al restaurar tiene que desaparecer.
        pantallas.despuesDeLaCopia = (
          await cdp.evaluar(
            "window.kiosquito.productos.crear({ nombre: 'Agregado después de la copia', codigo: '', descripcion: '', categoriaId: null, unidadVenta: 'UNIDAD', precioCentavos: 100, stockMinimoMilesimas: null, stockInicialMilesimas: 0 })",
          )
        )?.ok;
      }
    }
    const info = await cdp.evaluar('window.kiosquito.sistema.info()');
    const nodeExpuesto = await cdp.evaluar("typeof require !== 'undefined' || typeof process !== 'undefined'");
    const ipcExpuesto = await cdp.evaluar("typeof window.kiosquito.ipcRenderer !== 'undefined'");

    await cdp.evaluar('window.close()');
    cdp.cerrar();
    await Promise.race([termino, esperar(10000)]);
    return { url: pagina.url, texto, pantallas, ipcEmpleado, info, nodeExpuesto, ipcExpuesto };
  } finally {
    if (app.exitCode === null) app.kill();
  }
}

/** Ruta y un texto que solo aparece en esa pantalla. */
const PANTALLAS = [
  ['ventas', 'Nueva venta'],
  ['panel-control', 'Acciones rápidas'],
  ['stock', 'Productos registrados'],
  ['registro', 'Registro del día'],
  ['caja', 'Solo efectivo'],
  ['admin', 'Ticket promedio'],
  ['diagnostico', 'Versión del esquema'],
  ['configuracion', 'Código de recuperación'],
];

const CONTRASENA_PROPIETARIO = 'mostrador-2026';
const CONTRASENA_EMPLEADO = 'caja1';

/** Etapa 9: instalación nueva → clave equivocada → prueba gratis de 7 días con email. */
const PASOS_ACTIVACION = [
  [
    'activacion-clave-incorrecta',
    "await escribir('input[name=clave-licencia]', 'KQ-AAAAA-AAAAA-AAAAA-AAAAA'); await clicTexto('button', 'Activar licencia'); await esperarMs(800);",
    'no es correcta',
  ],
  ['activacion-email-invalido', "await escribir('input[name=email-prueba]', 'sin-arroba'); await clicTexto('button', 'Empezar la prueba');", 'Escribí un email válido'],
  [
    'activacion-prueba',
    "await escribir('input[name=email-prueba]', 'maria@kiosco-el-sol.com'); await clicTexto('button', 'Empezar la prueba'); await esperarMs(1000);",
    'Configuremos tu comercio',
  ],
];

/** Asistente inicial: validación, datos del comercio, contraseñas y código. */
const PASOS_ASISTENTE = [
  // Etapa 8: desde el asistente también se puede restaurar una copia (instalación nueva).
  ['asistente-restaurar', "await clicTexto('button', '¿Ya usabas Kiosquito? Restaurar una copia');", 'Elegí el archivo'],
  ['asistente-volver', "await clicTexto('button', 'Volver y configurar un comercio nuevo');", 'Configuremos tu comercio'],
  ['asistente-validacion', "await clic('.acceso__formulario button[type=submit]');", 'Escribí el nombre del comercio'],
  [
    'asistente-contrasenas',
    "await escribirEn('.acceso__formulario input', 0, 'Kiosco El Sol'); await escribirEn('.acceso__formulario input', 1, 'María López'); await escribirEn('.acceso__formulario input', 2, '20-12345678-6'); await escribirEn('.acceso__formulario input', 3, '381 555-1234'); await escribirEn('.acceso__formulario input', 4, 'San Martín 450, San Miguel de Tucumán'); await clic('.acceso__formulario button[type=submit]');",
    'Hay dos usuarios',
  ],
  [
    'asistente-codigo',
    `await escribirEn('.acceso__formulario input', 0, '${CONTRASENA_PROPIETARIO}'); await escribirEn('.acceso__formulario input', 1, '${CONTRASENA_PROPIETARIO}'); await escribirEn('.acceso__formulario input', 2, '${CONTRASENA_EMPLEADO}'); await escribirEn('.acceso__formulario input', 3, '${CONTRASENA_EMPLEADO}'); await clic('.acceso__formulario button[type=submit]'); await esperarMs(1500); window.__codigo = document.querySelector('[data-prueba=codigo-recuperacion]')?.textContent;`,
    'Guardá tu código de recuperación',
  ],
  ['asistente-fin', "await clic('.codigo__confirmacion input'); await clic('.acceso__enviar');", 'Nueva venta'],
];

/** Cierre de sesión, contraseña equivocada e ingreso como empleado. */
const PASOS_EMPLEADO = [
  ['ingreso', "await escape(); await clic('.logout-button'); await esperarMs(400); await clicTexto('.roles__nombre', 'Empleado');", 'Quién va a usar'],
  ['ingreso-error', "await escribir('input[name=contrasena]', 'equivocada'); await clic('.acceso__enviar');", 'La contraseña no es correcta'],
  ['empleado-ventas', `await escribir('input[name=contrasena]', '${CONTRASENA_EMPLEADO}'); await clic('.acceso__enviar');`, 'Nueva venta'],
];

/** El empleado ve la caja cerrada y puede abrirla, pero no el historial de cierres. */
const PASOS_CAJA_EMPLEADO = [
  ['empleado-caja', "location.hash = '#/caja'; await esperarMs(500);", 'La caja está cerrada'],
  // Matriz modificada el 15/12/2026: el empleado cancela ventas de su caja abierta, no las de cajas anteriores.
  ['empleado-abre-caja', "await escribirEn('.caja-form input', 0, '1000'); await clic('.caja-form button[type=submit]'); await esperarMs(500);", 'Efectivo esperado'],
  [
    'empleado-vende',
    "location.hash = '#/ventas'; await esperarMs(500); await escribir('.ventas-buscador input', '7790040123456'); await tecla('.ventas-buscador input', 'Enter'); await tecla(null, 'F2'); await esperarMs(200); await tecla('.finalizar-venta', 'Enter'); await esperarMs(600);",
    'Venta #3 registrada',
  ],
  [
    'empleado-cancela',
    "location.hash = '#/registro'; await esperarMs(600); await clic('.registro-item--clic', 0); await esperarMs(500); await clicTexto('.detalle-venta__acciones button', 'Cancelar venta'); await escribir('.devolucion-form > .campo input', 'Se marcó de más'); await clic('.devolucion-form button[type=submit]'); await esperarMs(600);",
    'Venta cancelada.',
  ],
  [
    'empleado-venta-anterior',
    "await escape(); await esperarMs(400); const filas = document.querySelectorAll('.registro-item--clic'); filas[filas.length - 1].click(); await esperarMs(500);",
    'es de una caja anterior',
  ],
];

/** El propietario revisa lo que devolvió el empleado. */
const PASOS_REVISION = [
  ['admin-devoluciones-empleado', "await escape(); location.hash = '#/admin'; await esperarMs(700);", 'Se marcó de más'],
  ['admin-estadisticas-semana', "await clicTexto('.estadisticas__periodos button', 'Últimos 7 días'); await esperarMs(500);", 'Por día'],
];

/** Copias de seguridad (etapa 8): activar, guardar la clave, elegir el pendrive y hacer una copia. */
const COPIAS = 'section[aria-label="Copias de seguridad"]';
const CONTRASENA_COPIAS = 'copias-del-sol-2026';
const VER_COPIAS = `document.querySelector('${COPIAS}').scrollIntoView({ block: 'start' });`;
const VER_ACTUALIZACIONES = "document.querySelector('section[aria-label=Actualizaciones]').scrollIntoView({ block: 'start' });";
/** Quinta apertura: el propietario busca, descarga e instala una actualización (con copia previa). */
const PASOS_ACTUALIZAR = [
  [
    'ingreso-propietario',
    "await clicTexto('.roles__nombre', 'Propietario'); await escribir('input[name=contrasena]', 'recuperada-2026'); await clic('.acceso__enviar'); await esperarMs(600);",
    'Nueva venta',
  ],
  [
    'actualizacion-disponible',
    `location.hash = '#/configuracion'; await esperarMs(700); ${'${VER}'} await clicTexto('button', 'Buscar actualizaciones'); await esperarMs(1000); ${'${VER}'}`,
    'Versión 9.9.9',
  ],
  ['actualizacion-descargada', `await clicTexto('button', 'Descargar'); await esperarMs(2500); ${'${VER}'}`, 'Instalar ahora'],
  ['actualizacion-confirmar', `await clicTexto('button', 'Instalar ahora'); await esperarMs(300); ${'${VER}'}`, 'Hacer la copia e instalar'],
  [
    'actualizacion-instalando',
    `await clicTexto('button', 'Hacer la copia e instalar'); for (let i = 0; i < 80 && !document.body.innerText.includes('se va a cerrar'); i++) await esperarMs(100); ${'${VER}'}`,
    'se va a cerrar',
  ],
].map(([n, a, b]) => [n, a.replaceAll('${VER}', VER_ACTUALIZACIONES), b]);

const VER_RESTAURAR = "document.querySelector('section[aria-label=\"Restaurar una copia\"]').scrollIntoView({ block: 'start' });";
const PASOS_COPIAS = [
  ['copias-sin-configurar', `await escape(); location.hash = '#/configuracion'; await esperarMs(700); ${VER_COPIAS}`, 'Activar copias de seguridad'],
  [
    'copias-clave',
    `await escribirEn('${COPIAS} input', 0, '${CONTRASENA_COPIAS}'); await escribirEn('${COPIAS} input', 1, '${CONTRASENA_COPIAS}'); await clicTexto('${COPIAS} button', 'Activar copias de seguridad'); await esperarMs(2000); window.__claveCopias = document.querySelector('[data-prueba=clave-copias]')?.textContent; ${VER_COPIAS}`,
    'ni siquiera el soporte',
  ],
  [
    'copias-pendrive',
    `await clic('${COPIAS} .casilla input'); await clicTexto('${COPIAS} button', 'Continuar'); await esperarMs(600); await clicTexto('${COPIAS} button', 'Elegir pendrive o carpeta…'); await esperarMs(600); ${VER_COPIAS}`,
    'Conectada',
  ],
  ['copias-manual', `await clicTexto('${COPIAS} button', 'Hacer una copia ahora'); await esperarMs(2500); ${VER_COPIAS}`, 'Copia hecha y comprobada'],
];

/** El propietario compró la licencia y la activa desde Ajustes, sin perder lo cargado en la prueba. */
const PASOS_LICENCIA_COMPRADA = [
  [
    'licencia-activada',
    "location.hash = '#/configuracion'; await esperarMs(700); document.querySelector('section[aria-label=Licencia]').scrollIntoView({ block: 'start' }); await escribir('input[name=clave-licencia]', '__CLAVE_LICENCIA__'); await clicTexto('button', 'Activar licencia'); await esperarMs(1200);",
    'Licencia activa',
  ],
];

/** Licencia dada de baja: al revisar, modo consulta. */
const PASOS_BAJA = [
  [
    'licencia-baja',
    "location.hash = '#/configuracion'; await esperarMs(700); document.querySelector('section[aria-label=Licencia]').scrollIntoView({ block: 'start' }); await clicTexto('button', 'Revisar ahora'); await esperarMs(1200);",
    'modo consulta',
  ],
  ['consulta-ventas', "location.hash = '#/ventas'; await esperarMs(600);", 'modo consulta'],
];

/** Tercera apertura: el propietario restaura la copia con la clave de recuperación impresa. */
const PASOS_INGRESO_PROPIETARIO = [
  ['ingreso-propietario', "await clicTexto('.roles__nombre', 'Propietario'); await escribir('input[name=contrasena]', 'recuperada-2026'); await clic('.acceso__enviar'); await esperarMs(600);", 'Nueva venta'],
];
const PASOS_RESTAURAR = [
  ...PASOS_INGRESO_PROPIETARIO,
  ['restaurar-elegir', "location.hash = '#/configuracion'; await esperarMs(700); await clicTexto('button', 'Elegir copia…'); await esperarMs(800); " + VER_RESTAURAR, 'Copia del'],
  [
    'restaurar-clave-incorrecta',
    "await escribir('input[name=credencial-copia]', 'no-es-la-clave'); [...document.querySelectorAll('.casilla')].find((c) => c.textContent.includes('Entiendo'))?.querySelector('input')?.click(); await esperarMs(150); await clicTexto('button', 'Restaurar esta copia'); await esperarMs(2500); " + VER_RESTAURAR,
    'no corresponden a esta copia',
  ],
  [
    'restaurar-reiniciando',
    "await escribir('input[name=credencial-copia]', __CLAVE__); await clicTexto('button', 'Restaurar esta copia'); for (let i = 0; i < 80 && !document.body.innerText.includes('se está reiniciando'); i++) await esperarMs(100); " + VER_RESTAURAR,
    'Kiosquito se está reiniciando',
  ],
];

/** El empleado consulta el stock y registra un ingreso, sin acciones del propietario. */
const PASOS_STOCK_EMPLEADO = [
  ['empleado-stock', "location.hash = '#/stock'; await esperarMs(500);", 'registrá la mercadería que llega'],
  ['empleado-ingreso', "await clic('.producto-stock-row:not(.producto-stock-row--vacia)', 0); await esperarMs(300); await clicTexto('.detalle-acciones button', '+ Ingresar mercadería'); await escribirEn('.stock-form input', 0, '6'); await clic('.stock-form button[type=submit]'); await esperarMs(500);", 'Ingreso registrado'],
];

/** El propietario olvidó la contraseña: la recupera con el código del asistente. */
const PASOS_RECUPERACION = [
  [
    'recuperacion',
    "await escape(); await clic('.logout-button'); await esperarMs(400); await clicTexto('.roles__nombre', 'Propietario'); await clic('.acceso__olvido');",
    'Recuperar acceso',
  ],
  [
    'recuperacion-codigo',
    "await escribirEn('.acceso__formulario input', 0, window.__codigo.toLowerCase()); await escribirEn('.acceso__formulario input', 1, 'recuperada-2026'); await escribirEn('.acceso__formulario input', 2, 'recuperada-2026'); await clic('.acceso__formulario button[type=submit]'); await esperarMs(1500);",
    'Listo. Este es tu nuevo código',
  ],
  ['recuperacion-fin', "await clic('.codigo__confirmacion input'); await clic('.acceso__enviar');", 'Nueva venta'],
];

/** Ayudas que se inyectan en la página para simular al usuario. */
const AYUDAS_DOM = `
  const esperarMs = (ms) => new Promise((r) => setTimeout(r, ms));
  const clic = async (selector, indice = 0) => { document.querySelectorAll(selector)[indice]?.click(); await esperarMs(150); };
  const clicTexto = async (selector, texto) => { [...document.querySelectorAll(selector)].find((e) => e.textContent.trim() === texto)?.click(); await esperarMs(150); };
  const escribir = async (selector, valor) => {
    const campo = document.querySelector(selector);
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(campo, valor);
    campo.dispatchEvent(new Event('input', { bubbles: true }));
    await esperarMs(150);
  };
  const escribirEn = async (selector, indice, valor) => {
    const campo = document.querySelectorAll(selector)[indice];
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(campo, valor);
    campo.dispatchEvent(new Event('input', { bubbles: true }));
    await esperarMs(100);
  };
  const elegir = async (selector, indice, valor) => {
    const campo = document.querySelectorAll(selector)[indice];
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(campo, valor);
    campo.dispatchEvent(new Event('change', { bubbles: true }));
    await esperarMs(150);
  };
  const tecla = async (selector, key) => {
    const destino = selector ? document.querySelector(selector) : document;
    destino.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
    await esperarMs(150);
  };
  const escape = async () => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); await esperarMs(150); };
`;

/** Stock real (sin datos de demostración): alta, ingreso, ajuste, corrección y producto por kilo. */
const F = '#formulario-producto input';
const PASOS_STOCK = [
  ['stock-vacio', "location.hash = '#/stock'; await esperarMs(500);", 'Todavía no hay productos cargados'],
  ['producto-validacion', "await clic('.stock-new-button'); await esperarMs(200); await clic('.modal__pie .boton--primario');", 'Escribí el nombre del producto'],
  [
    'producto-nuevo',
    `await escribirEn('${F}', 0, 'Alfajor triple'); await escribirEn('${F}', 1, '7790040123456'); await escribirEn('${F}', 2, '1500'); await escribirEn('${F}', 3, '24'); await escribirEn('${F}', 4, '10'); await elegir('#formulario-producto select', 1, 'nueva'); await escribirEn('${F}', 3, 'Golosinas');`,
    'Nombre de la nueva categoría',
  ],
  ['producto-detalle', "await clic('.modal__pie .boton--primario'); await esperarMs(600);", 'Historial de movimientos'],
  ['producto-ingreso', "await clicTexto('.detalle-acciones button', '+ Ingresar mercadería'); await escribirEn('.stock-form input', 0, '12'); await escribirEn('.stock-form input', 1, 'Remito 0001-123'); await clic('.stock-form button[type=submit]'); await esperarMs(500);", 'Ingreso registrado'],
  ['producto-ajuste', "await clicTexto('.detalle-acciones button', 'Ajustar stock'); await escribirEn('.stock-form input', 0, '30'); await clic('.stock-form button[type=submit]'); await esperarMs(500);", 'Ajuste registrado'],
  ['producto-correccion', "await clic('.historial__corregir', 1); await escribirEn('.stock-form input', 0, '10'); await escribirEn('.stock-form input', 1, 'Llegaron 10, no 12'); await clic('.stock-form button[type=submit]'); await esperarMs(500);", 'Corregido: vale +10'],
  [
    'producto-kilo',
    `await escape(); await clic('.stock-new-button'); await esperarMs(200); await escribirEn('${F}', 0, 'Queso cremoso'); await elegir('#formulario-producto select', 0, 'KG'); await escribirEn('${F}', 2, '12500'); await escribirEn('${F}', 3, '2,5'); await clic('.modal__pie .boton--primario'); await esperarMs(600);`,
    '2,5 kg',
  ],
  ['stock-lista', "await escape(); await esperarMs(300);", 'Queso cremoso'],
  ['ventas-productos', "location.hash = '#/ventas'; await esperarMs(500);", 'Alfajor triple'],
];

/** Caja: abrir desde la venta, ingreso, egreso, registro del día y cierre con arqueo. */
const PASOS_CAJA = [
  ['venta-caja-cerrada', "location.hash = '#/ventas'; await esperarMs(500);", 'La caja está cerrada'],
  ['caja-abrir-desde-venta', "await clic('.aviso-caja button'); await esperarMs(200); await escribirEn('.modal .caja-form input', 0, '20000'); await clic('.modal .caja-form button[type=submit]'); await esperarMs(500);", 'Nueva venta'],
  // Ventas por teclado y lector (etapa 5), con la caja recién abierta.
  ['venta-escaneo', "await escribir('.ventas-buscador input', '2*7790040123456'); await tecla('.ventas-buscador input', 'Enter');", '2 productos'],
  ['venta-mas', "await tecla('.ventas-buscador input', '+');", '3 productos'],
  ['venta-kilo', "await escribir('.ventas-buscador input', 'queso'); await tecla('.ventas-buscador input', 'Enter'); await esperarMs(200);", 'Peso en gramos'],
  ['venta-kilo-agregado', "await escribirEn('#formulario-peso input', 0, '250'); await clic('.modal__pie .boton--primario'); await esperarMs(200);", '4 productos'],
  ['venta-cobro', "await tecla(null, 'F2'); await esperarMs(200);", 'Paga con'],
  // Con F2 el foco pasa al panel de cobro: así Enter confirma sin tocar el mouse.
  ['venta-cobro-foco', "document.body.dataset.focoCobro = document.activeElement?.closest('.finalizar-venta') ? 'si' : 'no';", 'Paga con'],
  ['venta-vuelto', "await escribirEn('.finalizar-paga-con input', 0, '10000');", 'Vuelto'],
  ['venta-confirmada', "await tecla('.finalizar-paga-con input', 'Enter'); await esperarMs(600);", 'Venta #1 registrada'],
  [
    'venta-tarjeta',
    "await escribir('.ventas-buscador input', '7790040123456'); await tecla('.ventas-buscador input', 'Enter'); await tecla(null, 'F2'); await esperarMs(200); await tecla('.finalizar-venta', '3'); const panel = document.querySelector('.finalizar-venta'); panel.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); panel.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); await esperarMs(800);",
    'Venta #2 registrada',
  ],
  ['caja-abierta', "location.hash = '#/caja'; await esperarMs(500);", 'Efectivo esperado'],
  ['caja-ingreso', "await clicTexto('.caja__acciones button', '+ Ingreso'); await escribirEn('#formulario-movimiento-caja input', 0, '5000'); await escribirEn('#formulario-movimiento-caja input', 1, 'Cambio del banco'); await clic('.modal__pie .boton--primario'); await esperarMs(500);", 'Ingreso registrado.'],
  ['caja-egreso', "await clicTexto('.caja__acciones button', '− Egreso'); await escribirEn('#formulario-movimiento-caja input', 0, '3500,50'); await escribirEn('#formulario-movimiento-caja input', 1, 'Compra de bolsas'); await clic('.modal__pie .boton--primario'); await esperarMs(500);", 'Egreso registrado.'],
  ['registro-caja', "location.hash = '#/registro'; await esperarMs(600);", 'Venta #1 · Efectivo'],
  ['registro-detalle-venta', "await clic('.registro-item--clic', 1); await esperarMs(500);", 'Vuelto'],
  // Devoluciones (etapa 6): un alfajor vencido de la venta #1 (efectivo, sin volver al stock) y cancelación de la #2 (tarjeta).
  ['devolucion-formulario', "await clicTexto('.detalle-venta__acciones button', 'Registrar devolución'); await esperarMs(200);", 'Motivo'],
  [
    'devolucion-registrada',
    "await escribirEn('.devolucion-form__tabla input.campo__entrada', 0, '1'); await clic('.devolucion-form__casilla', 0); await escribir('.devolucion-form > .campo input', 'Alfajor vencido'); await clic('.devolucion-form button[type=submit]'); await esperarMs(600);",
    'Devolución registrada',
  ],
  ['cancelacion-formulario', "await escape(); await esperarMs(400); await clic('.registro-item--clic', 1); await esperarMs(500); await clicTexto('.detalle-venta__acciones button', 'Cancelar venta'); await esperarMs(200);", 'Ya le devolví el dinero'],
  ['cancelacion-pendiente', "await escribir('.devolucion-form > .campo input', 'Se cobró dos veces'); await clic('.devolucion-form button[type=submit]'); await esperarMs(600);", 'Reintegro pendiente'],
  ['cancelacion-entregada', "await clicTexto('.detalle-venta__reintegro button', 'Marcar entregado'); await esperarMs(600);", 'Reintegrado por tarjeta'],
  ['caja-arqueo', "await escape(); location.hash = '#/caja'; await esperarMs(500); await clicTexto('.caja__acciones button', 'Cerrar caja'); await escribirEn('#formulario-cierre input', 0, '21000');", 'Faltan'],
  ['caja-cerrada', "await clic('.modal__pie .boton--primario'); await esperarMs(600);", 'Caja cerrada'],
  ['caja-historial', "await clic('.modal__pie .boton--primario'); await esperarMs(500);", 'Historial de cierres'],
];

/** Interacciones con datos de demostración: [captura, acción, texto que debe aparecer]. */
const PASOS_DEMO = [
  ['venta-carrito', "location.hash = '#/ventas'; await esperarMs(400); await clic('.producto-card:not(:disabled)', 0); await clic('.producto-card:not(:disabled)', 0); await clic('.producto-card:not(:disabled)', 8); await clic('.producto-card:not(:disabled)', 14);", 'Cobrar (F2)'],
  ['venta-busqueda', "await escribir('.ventas-buscador input', 'queso');", 'Queso cremoso'],
  ['venta-categoria', "await escribir('.ventas-buscador input', ''); await clicTexto('.categoria-btn', 'Golosinas');", 'Alfajor'],
  ['venta-finalizar', "await clic('.btn-cobrar'); await clicTexto('.finalizar-metodo', 'Transferencia');", 'Método de pago'],
  ['stock-filtro-bajo', "location.hash = '#/stock'; await esperarMs(400); await clicTexto('.stock-filtro', 'Stock bajo');", 'Productos registrados'],
  ['stock-pagina-2', "await clicTexto('.stock-filtro', 'Todos'); await clicTexto('.paginacion button', '2');", 'Mostrando 11'],
  ['stock-detalle', "await clic('.producto-stock-row:not(.producto-stock-row--vacia)', 0);", 'Historial de movimientos'],
  ['stock-reposicion', "await escape(); await clic('.reposicion-producto', 0);", 'Producto sin stock'],
  ['stock-nuevo', "await escape(); await clic('.stock-new-button');", 'Nuevo producto'],
  ['registro-egresos', "await escape(); location.hash = '#/registro'; await esperarMs(400); await clicTexto('.filtro-btn', 'Egresos');", 'Egreso manual'],
];

function verificar(condicion, mensaje) {
  if (!condicion) throw new Error(`FALLÓ: ${mensaje}`);
  console.log(`  ✓ ${mensaje}`);
}

try {
  console.log('Primera apertura');
  const primera = await abrirYLeer(true, 'Bienvenido a Kiosquito');
  verificar(primera.url.startsWith('app://kiosquito/'), `la interfaz se sirve por app:// (${primera.url})`);
  verificar(primera.texto.includes('Bienvenido a Kiosquito'), 'el primer uso pide activar la licencia o empezar la prueba');
  for (const [nombre] of PASOS_ACTIVACION) verificar(primera.pantallas[nombre] === true, `licencia: ${nombre}`);
  for (const [nombre] of PASOS_ASISTENTE) verificar(primera.pantallas[nombre] === true, `asistente: ${nombre}`);
  for (const [ruta] of PANTALLAS) verificar(primera.pantallas[ruta] === true, `la pantalla ${ruta} se dibuja`);
  if (demo) for (const [nombre] of PASOS_DEMO) verificar(primera.pantallas[nombre] === true, `con datos: ${nombre}`);
  if (!demo) {
    for (const [nombre] of PASOS_STOCK) verificar(primera.pantallas[nombre] === true, `stock: ${nombre}`);
    verificar(primera.pantallas.stockAlfajor === 28000, `el stock guardado es la suma de los movimientos (${primera.pantallas.stockAlfajor})`);
    verificar(primera.pantallas.categoriaAlfajor === 'Golosinas', 'la categoría creada desde el formulario quedó asignada');
    for (const [nombre] of PASOS_CAJA) verificar(primera.pantallas[nombre] === true, `caja: ${nombre}`);
    verificar(primera.pantallas.avisoCajaOculto === true, 'al abrir la caja desde la venta, el aviso desaparece');
    const entra = primera.pantallas.ventasEntra;
    verificar(
      entra && (entra.ancho <= 1100 || (entra.desborda <= 1 && entra.cobrar !== null && entra.cobrar <= 0)),
      `Ventas entra en la ventana con el aviso arriba (${JSON.stringify(entra)})`,
    );
    verificar(primera.pantallas.focoCobro === 'si', `con F2 el foco pasa al cobro y Enter confirma (${primera.pantallas.focoCobro})`);
    const cierre = primera.pantallas.cierre;
    const [tarjeta, efectivo] = primera.pantallas.listaVentas ?? [];
    verificar(primera.pantallas.listaVentas?.length === 2, `doble Enter al cobrar con tarjeta registró una sola venta (${primera.pantallas.listaVentas?.length} ventas)`);
    verificar(
      efectivo?.totalCentavos === 762500 && efectivo?.metodoPago === 'EFECTIVO' && efectivo?.detalle === 'Alfajor triple x3, Queso cremoso 0,25 kg',
      `venta por teclado: 3 alfajores + 250 g de queso = $ 7.625 en efectivo (${efectivo?.totalCentavos}, ${efectivo?.detalle})`,
    );
    verificar(tarjeta?.totalCentavos === 150000 && tarjeta?.metodoPago === 'TARJETA', 'venta con tarjeta (tecla 3) de $ 1.500');
    // Caja: 20.000 + venta en efectivo 7.625 + ingreso 5.000 − egreso 3.500,50 − devolución en efectivo 1.500 = 27.624,50.
    // La venta con tarjeta y su cancelación no pasan por la caja.
    verificar(
      cierre?.esperadoCentavos === 2762450 && cierre?.diferenciaCentavos === -662450 && cierre?.totales?.devolucionesCentavos === 150000,
      `el cierre guardó esperado 27.624,50 (venta en efectivo menos la devolución), contado 21.000 y faltante 6.624,50 (${cierre?.esperadoCentavos} / ${cierre?.diferenciaCentavos})`,
    );
    verificar(
      efectivo?.estado === 'DEVOLUCION_PARCIAL' && tarjeta?.estado === 'CANCELADA',
      `la venta #1 quedó con devolución parcial y la #2 cancelada (${efectivo?.estado} / ${tarjeta?.estado})`,
    );
    for (const nombre of ['devolucion-formulario', 'devolucion-registrada', 'cancelacion-formulario', 'cancelacion-pendiente', 'cancelacion-entregada']) {
      verificar(primera.pantallas[nombre] === true, `devoluciones: ${nombre}`);
    }
    for (const [nombre] of PASOS_CAJA_EMPLEADO) verificar(primera.pantallas[nombre] === true, `caja como empleado: ${nombre}`);
    verificar(primera.pantallas.cajaEmpleado === true, 'el empleado no ve el historial de cierres');
    verificar(primera.pantallas.sinBotonesVentaAnterior === true, 'el empleado no ve cancelar ni devolver en una venta de una caja anterior');
    for (const [nombre] of PASOS_REVISION) verificar(primera.pantallas[nombre] === true, `revisión del propietario: ${nombre}`);
    // Estadísticas de hoy: ventas 7.625 + 1.500 + 1.500 − devoluciones 1.500 × 3 = 6.125; una venta sin cancelar.
    const est = primera.pantallas.estadisticas;
    verificar(
      est?.netoCentavos === 612500 && est?.cantidadVentas === 1 && est?.cantidadCanceladas === 2 && est?.devolucionesEmpleadoCentavos === 150000,
      `estadísticas de hoy: neto $ 6.125, 1 venta, 2 canceladas, $ 1.500 devueltos por el empleado (${est?.netoCentavos}, ${est?.cantidadVentas}, ${est?.cantidadCanceladas})`,
    );
    verificar(
      JSON.stringify(est?.masVendidos?.map((p) => [p.nombre, p.cantidadMilesimas, p.importeCentavos])) ===
        JSON.stringify([['Queso cremoso', 250, 312500], ['Alfajor triple', 2000, 300000]]),
      `más vendidos, netos de devoluciones: queso 0,25 kg y 2 alfajores (${JSON.stringify(est?.masVendidos?.map((p) => p.nombre))})`,
    );
    verificar(est?.caja?.cierres === 1 && est?.caja?.faltantesCentavos === 662450, 'estadísticas de caja: un cierre con faltante de $ 6.624,50');
    for (const [nombre] of PASOS_COPIAS) verificar(primera.pantallas[nombre] === true, `copias: ${nombre}`);
    claveCopias = primera.pantallas.claveCopias;
    verificar(primera.pantallas.avisoPrueba?.includes('quedan 7 días'), `durante la prueba se avisa cuántos días quedan (${primera.pantallas.avisoPrueba})`);
    verificar(primera.pantallas['licencia-activada'] === true, 'el propietario activó la licencia comprada desde Ajustes');
    verificar(
      primera.pantallas.licenciaActiva?.modo === 'ACTIVA' && primera.pantallas.licenciaActiva?.titular === 'maria@kiosco-el-sol.com',
      'la licencia quedó activa a nombre del comprador',
    );
    verificar(/^([0-9A-Z]{4}-){6}[0-9A-Z]{4}$/.test(claveCopias ?? ''), 'se mostró la clave de recuperación de las copias');
    verificar(primera.pantallas.archivosPendrive?.length === 1, `la copia quedó en el pendrive (${primera.pantallas.archivosPendrive})`);
    verificar(primera.pantallas.copiaCifrada === true, 'la copia está cifrada: no se lee ningún dato del comercio');
    verificar(primera.pantallas.despuesDeLaCopia === true, 'se cargó un producto después de la copia');
    for (const [nombre] of PASOS_STOCK_EMPLEADO) verificar(primera.pantallas[nombre] === true, `stock como empleado: ${nombre}`);
    verificar(primera.pantallas.stockEmpleado === true, 'el empleado no ve alta, ajuste ni baja de productos');
  }
  for (const [nombre] of PASOS_EMPLEADO) verificar(primera.pantallas[nombre] === true, `sesión: ${nombre}`);
  verificar(primera.pantallas.menuEmpleado === true, 'el empleado no ve Administración ni Ajustes');
  verificar(primera.pantallas.rutaAdminBloqueada === true, 'el empleado que abre #/admin vuelve a Ventas');
  for (const [operacion, resultado] of Object.entries(primera.ipcEmpleado)) {
    const codigo = resultado?.error?.codigo;
    const esperado = operacion === 'reconfigurar' ? 'YA_CONFIGURADO' : 'NO_AUTORIZADO';
    verificar(codigo === esperado, `IPC directo como empleado (${operacion}): ${codigo}`);
  }
  for (const [nombre] of PASOS_RECUPERACION) verificar(primera.pantallas[nombre] === true, `recuperación: ${nombre}`);
  verificar(primera.info?.ok === true, 'window.kiosquito.sistema.info() responde por IPC');
  verificar(primera.info?.datos.base.versionEsquema >= 1, `la base quedó migrada (esquema ${primera.info?.datos.base.versionEsquema})`);
  verificar(primera.nodeExpuesto === false, 'la interfaz no tiene acceso a require ni a process');
  verificar(primera.ipcExpuesto === false, 'la interfaz no tiene acceso a ipcRenderer');

  console.log('Segunda apertura');
  const segunda = await abrirYLeer(false, 'Quién va a usar');
  verificar(segunda.texto.includes('Quién va a usar'), 'al volver a abrir pide ingresar (la sesión no se guarda)');
  verificar(segunda.info?.datos.base.cierreAnteriorLimpio === true, 'el cierre anterior se registró como normal');
  verificar(segunda.info?.datos.arranqueMs > 0, `tiempo de inicio medido: ${segunda.info?.datos.arranqueMs} ms`);

  if (!demo) {
    console.log('Tercera apertura: restaurar la copia');
    const tercera = await abrirYLeer('restaurar', 'Quién va a usar');
    for (const [nombre] of PASOS_RESTAURAR) verificar(tercera.pantallas[nombre] === true, `restauración: ${nombre}`);
    verificar(tercera.pantallas.cerroSola === true, 'con la copia lista, la aplicación se cerró sola para reiniciarse');

    console.log('Cuarta apertura: datos de la copia');
    const cuarta = await abrirYLeer('restaurada', 'Quién va a usar');
    verificar(cuarta.pantallas['ingreso-propietario'] === true, 'después de restaurar se ingresa con la contraseña que tenía la copia');
    verificar(
      cuarta.pantallas.productos?.includes('Alfajor triple') && !cuarta.pantallas.productos?.includes('Agregado después de la copia'),
      `los datos son los de la copia: está el alfajor y no lo cargado después (${cuarta.pantallas.productos})`,
    );
    verificar(cuarta.pantallas.respaldos?.restauracion?.archivo?.endsWith('.kqb'), 'Ajustes informa desde qué copia se restauró');
    verificar(
      cuarta.pantallas.respaldos?.ultimas?.some((c) => c.tipo === 'PREVIO_RESTAURACION') ||
        readdirSync(pendrive).some((n) => n.includes('antes-de-restaurar')),
      'antes de restaurar se guardó una copia de los datos que había',
    );
    verificar(cuarta.info?.datos.base.cierreAnteriorLimpio === true, 'la base restaurada abre sin aviso de cierre inesperado');
    verificar(cuarta.pantallas.licenciaTrasRestaurar === 'ACTIVA', 'restaurar una copia no toca la licencia de la PC');
    for (const [nombre] of PASOS_BAJA) verificar(cuarta.pantallas[nombre] === true, `licencia dada de baja: ${nombre}`);
    verificar(cuarta.pantallas.ventaEnConsulta?.error?.codigo === 'SIN_LICENCIA', 'en modo consulta no se registran operaciones nuevas');
    verificar(cuarta.pantallas.listarEnConsulta === true, 'en modo consulta se pueden ver los datos');

    console.log('Quinta apertura: actualizar');
    const quinta = await abrirYLeer('actualizar', 'Quién va a usar');
    for (const [nombre] of PASOS_ACTUALIZAR) verificar(quinta.pantallas[nombre] === true, `actualización: ${nombre}`);
    verificar(quinta.pantallas.cerroSola === true, 'para instalar, Kiosquito se cerró solo');
    const descargado = join(datos, 'actualizaciones', ARCHIVO_ACTUALIZACION);
    verificar(readFileSync(descargado).equals(instaladorFalso), 'el instalador descargado es idéntico al publicado');
    verificar(
      readFileSync(`${descargado}.ejecutado`, 'utf8') === '/S --updated --force-run',
      'se lanzó el instalador en modo silencioso, con reapertura al terminar',
    );
    verificar(readdirSync(pendrive).some((n) => n.includes('antes-de-actualizar')), 'antes de instalar se hizo una copia cifrada de los datos');
  }

  console.log(`\nPrueba de punta a punta: OK · Electron ${segunda.info.datos.versiones.electron} · SQLite ${segunda.info.datos.versiones.sqlite}`);
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  rmSync(datos, { recursive: true, force: true });
  rmSync(pendrive, { recursive: true, force: true });
  rmSync(carpetaActualizaciones, { recursive: true, force: true });
  servidorLicencias.kill('SIGTERM');
  await new Promise((r) => servidorLicencias.on('exit', r));
  postgres.detener();
}
