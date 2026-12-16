/**
 * Cortes de luz (etapa 11): abre la aplicación real, la pone a trabajar y la mata de golpe
 * (SIGKILL a todo el grupo de procesos), muchas veces seguidas. Después de cada corte revisa la base
 * con un proceso aparte, antes de volver a abrir la app:
 *
 * - integridad de SQLite y claves foráneas;
 * - cada venta confirmada en pantalla sigue estando (nada confirmado se pierde);
 * - nada a medias: cada venta suma sus ítems, cada ítem tiene su movimiento de stock, la cadena de
 *   movimientos de cada producto cierra con su stock y los números de venta no tienen huecos;
 * - una carga masiva cortada no deja productos sueltos (entra entera o no entra);
 * - en el pendrive no queda una copia a medias con nombre de copia buena.
 *
 * Un SIGKILL corta el programa pero no el disco: el corte de luz de verdad (que además pierde lo que
 * el disco tenía en su caché) se prueba en la máquina virtual con «Apagar» de VirtualBox.
 *
 *   KIOSQUITO_MEDICION=1 npm run build
 *   xvfb-run -a node scripts/cortes-de-luz.mjs [--cortes 20]
 */
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { abrirApp, esperar, prepararComercio, revisarBase, venta } from './app-prueba.mjs';

const i = process.argv.indexOf('--cortes');
const cortes = i >= 0 ? Number(process.argv[i + 1]) : 20;
const CONTRASENA = 'cortes-de-luz-2026';
const azar = (desde, hasta) => desde + Math.floor(Math.random() * (hasta - desde));

const datos = mkdtempSync(join(tmpdir(), 'kiosquito-cortes-'));
const pendrive = mkdtempSync(join(tmpdir(), 'kiosquito-cortes-pendrive-'));
const abrir = () => abrirApp({ datos, pendrive, puerto: 9356 });
const revisar = () => revisarBase(join(datos, 'kiosquito.db'));
const fallas = [];
const confirmadas = new Set();
let rechazoVisto = false;

/** Vende sin parar hasta el corte. */
async function vender(k, productos, hasta) {
  let cantidad = 0;
  while (Date.now() < hasta) {
    const r = await k.evaluar(venta(productos));
    if (r?.cortado) break;
    if (r?.ok) {
      confirmadas.add(r.datos.id);
      cantidad++;
    } else if (!rechazoVisto) {
      rechazoVisto = true;
      console.log(`  (una venta no se confirmó: ${JSON.stringify(r?.error ?? r)})`);
    }
  }
  return cantidad;
}

console.log(`Cortes de luz: ${cortes} cortes. Datos en ${datos}`);
let productos;
{
  const k = await abrir();
  productos = await prepararComercio(k, { contrasena: CONTRASENA, pendrive: true });
  await k.cortar();
}

let ventasAntes = 0;
for (let corte = 1; corte <= cortes; corte++) {
  const k = await abrir();
  await k.ipc(`acceso.iniciarSesion({ rol: 'OWNER', contrasena: '${CONTRASENA}' })`);
  let que = 'ventas';
  if (corte % 5 === 0) {
    que = 'carga masiva'; // una transacción de 5000 productos
    void k.evaluar('window.kiosquito.medicion.cargarProductos({ cantidad: 5000 })');
    await esperar(azar(20, 600));
  } else if (corte % 3 === 0) {
    que = 'copia de seguridad';
    void k.evaluar('window.kiosquito.respaldos.crear()');
    await esperar(azar(10, 400));
  } else {
    const trabajo = vender(k, productos, Date.now() + 10_000);
    await esperar(azar(300, 3500));
    await k.cortar();
    await trabajo;
  }
  await k.cortar();

  const r = revisar();
  const perdidas = [...confirmadas].filter((v) => !r.ventas.includes(v));
  const problemas = [...r.problemas];
  if (perdidas.length > 0) problemas.push(`se perdieron ventas confirmadas: ${perdidas.join(', ')}`);
  if ((r.productos - 300) % 5000 !== 0) problemas.push(`carga masiva a medias (${r.productos} productos)`);
  const raras = readdirSync(pendrive).filter((n) => !n.endsWith('.kqb') && !n.endsWith('.kqb.part'));
  if (raras.length > 0) problemas.push(`archivos inesperados en el pendrive: ${raras.join(', ')}`);
  fallas.push(...problemas.map((p) => `corte ${corte}: ${p}`));
  console.log(
    `  corte ${String(corte).padStart(2)} durante ${que.padEnd(18)} ${problemas.length === 0 ? 'OK' : 'FALLA'} · ${r.ventas.length} ventas (+${r.ventas.length - ventasAntes}) · ${r.productos} productos`,
  );
  ventasAntes = r.ventas.length;
}

// Después de todo: la app abre, cobra, limpia las copias a medias y hace una copia completa.
{
  const k = await abrir();
  await k.ipc(`acceso.iniciarSesion({ rol: 'OWNER', contrasena: '${CONTRASENA}' })`);
  const vendidas = await vender(k, productos, Date.now() + 1500);
  if (vendidas === 0) fallas.push('después de los cortes no se pudo seguir vendiendo');
  const copia = await k.ipc('respaldos.crear()').catch((e) => ({ error: e.message }));
  if (copia.error) fallas.push(`después de los cortes la copia falló: ${copia.error}`);
  await k.cortar();
  const r = revisar();
  fallas.push(...r.problemas.map((p) => `final: ${p}`));
  console.log(`  final: ${vendidas} ventas más y copia ${copia.error ? 'FALLÓ' : 'OK'} · pendrive: ${readdirSync(pendrive).join(', ')}`);
}

if (fallas.length > 0) {
  console.error(`\n${fallas.length} fallas:\n- ${fallas.join('\n- ')}\nDatos conservados en ${datos}`);
  process.exit(1);
}
console.log(`\nCortes de luz: OK (${cortes} cortes, ${confirmadas.size} ventas confirmadas, ninguna perdida ni a medias)`);
rmSync(datos, { recursive: true, force: true });
rmSync(pendrive, { recursive: true, force: true });
