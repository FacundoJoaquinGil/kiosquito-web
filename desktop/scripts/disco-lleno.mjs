/**
 * Disco lleno de verdad (etapa 11, solo Linux): la base vive en un disco chico propio (por ejemplo un
 * tmpfs de 300 MB) y se lo llena con un archivo de relleno mientras la app vende.
 *
 *   sudo mount -t tmpfs -o size=300m tmpfs /tmp/lleno
 *   KIOSQUITO_MEDICION=1 npm run build
 *   xvfb-run -a node scripts/disco-lleno.mjs --carpeta /tmp/lleno
 *
 * 1. Con el disco lleno de golpe (entre dos controles de espacio) las ventas fallan con DISCO_LLENO,
 *    la app sigue respondiendo y no queda nada a medias.
 * 2. En el control siguiente pasa a «crítico»: se ve el aviso y las ventas se rechazan antes de
 *    intentar escribir, con un mensaje claro; las consultas siguen.
 * 3. Cortada y vuelta a abrir con el disco todavía lleno, la app abre y deja consultar.
 * 4. Al liberar espacio se vuelve a vender sin reiniciar, y la base queda sana.
 */
import { closeSync, mkdirSync, openSync, rmSync, statfsSync, writeSync } from 'node:fs';
import { join } from 'node:path';

import { abrirApp, esperar, prepararComercio, raiz, revisarBase, venta } from './app-prueba.mjs';

const i = process.argv.indexOf('--carpeta');
const carpeta = i >= 0 ? process.argv[i + 1] : null;
if (!carpeta) throw new Error('Falta --carpeta: un disco chico y propio (ver el comentario del principio)');
const libreMb = () => {
  const s = statfsSync(carpeta);
  return Math.round((s.bavail * s.bsize) / 2 ** 20);
};
if (libreMb() > 2048) throw new Error(`${carpeta} tiene ${libreMb()} MB libres: usá un disco chico propio, no se va a llenar el disco de la PC`);

const datos = join(carpeta, 'datos');
const pendrive = join(carpeta, 'pendrive');
const relleno = join(carpeta, 'relleno.bin');
rmSync(datos, { recursive: true, force: true });
rmSync(relleno, { force: true });
mkdirSync(datos, { recursive: true });
mkdirSync(pendrive, { recursive: true });
const CONTRASENA = 'disco-lleno-2026';
const abrir = () => abrirApp({ datos, pendrive, puerto: 9357 });
const fallas = [];
const verificar = (condicion, texto) => {
  console.log(`  ${condicion ? 'OK   ' : 'FALLA'} ${texto}`);
  if (!condicion) fallas.push(texto);
};

/** Llena el disco hasta dejar `dejarMb` libres (0 = hasta el último byte). */
function llenar(dejarMb) {
  const archivo = openSync(relleno, 'a');
  try {
    for (const tamano of [2 ** 20, 64 * 1024, 4096, 512]) {
      const bloque = Buffer.alloc(tamano, 7);
      try {
        while (libreMb() > dejarMb || dejarMb === 0) writeSync(archivo, bloque);
      } catch (error) {
        if (error.code !== 'ENOSPC') throw error;
      }
      if (dejarMb > 0) break;
    }
  } finally {
    closeSync(archivo);
  }
}

console.log(`Disco lleno en ${carpeta} (${libreMb()} MB libres)`);
let k = await abrir();
const productos = await prepararComercio(k, { contrasena: CONTRASENA });
let vendidas = 0;
for (let n = 0; n < 20; n++) if ((await k.evaluar(venta(productos)))?.ok) vendidas++;
verificar(vendidas === 20, `con espacio se vende (${vendidas}/20)`);

// 1. Lleno de golpe, sin esperar al control de espacio.
llenar(0);
const codigos = {};
for (let n = 0; n < 40; n++) {
  const r = await k.evaluar(venta(productos));
  const codigo = r?.ok ? 'OK' : (r?.error?.codigo ?? 'SIN_RESPUESTA');
  codigos[codigo] = (codigos[codigo] ?? 0) + 1;
}
console.log(`  disco en 0 MB · resultado de 40 ventas: ${JSON.stringify(codigos)}`);
verificar(Object.keys(codigos).every((c) => c === 'OK' || c === 'DISCO_LLENO'), 'con el disco lleno las ventas solo fallan con DISCO_LLENO');
verificar((await k.evaluar('window.kiosquito.caja.estado()'))?.ok === true, 'la app sigue respondiendo');

// 2. En el control siguiente (cada 30 s) pasa a crítico.
await esperar(31_000);
const disco = await k.ipc('sistema.disco()');
verificar(disco.nivel === 'CRITICO', `el control de espacio lo detecta (${disco.nivel})`);
const rechazada = await k.evaluar(venta(productos));
verificar(rechazada?.error?.codigo === 'DISCO_LLENO' && /muy poco espacio/.test(rechazada.error.mensaje), `la venta se rechaza con un mensaje claro: «${rechazada?.error?.mensaje}»`);
verificar(Array.isArray(await k.ipc('productos.listar()')), 'las consultas siguen');
await k.evaluar("location.hash = '#/ventas'");
await esperar(31_000); // el aviso de la pantalla también revisa cada 30 s
await k.captura(join(raiz, '.tmp', 'disco-lleno.png'));
verificar(/espacio/i.test(await k.evaluar("document.querySelector('.aviso-disco')?.innerText ?? ''")), 'se ve el aviso de disco lleno');

// 3. Corte con el disco lleno y vuelta a abrir todavía lleno.
await k.cortar();
k = await abrir().catch((error) => ({ error }));
verificar(!k.error, `abre con el disco lleno ${k.error ? `(${k.error.message})` : ''}`);
if (!k.error) {
  await k.ipc(`acceso.iniciarSesion({ rol: 'OWNER', contrasena: '${CONTRASENA}' })`).catch((e) => fallas.push(`iniciar sesión con el disco lleno: ${e.message}`));
  verificar(Array.isArray(await k.ipc('productos.listar()').catch(() => null)), 'con el disco lleno se puede consultar');

  // 4. Se libera espacio: se vuelve a vender sin reiniciar.
  rmSync(relleno, { force: true });
  await esperar(3_500); // con el disco crítico se vuelve a medir antes de rechazar (cada 3 s como mucho)
  let despues = 0;
  for (let n = 0; n < 20; n++) if ((await k.evaluar(venta(productos)))?.ok) despues++;
  verificar(despues === 20, `al liberar espacio se vuelve a vender sin reiniciar (${despues}/20)`);
  await k.cortar();
}
rmSync(relleno, { force: true });
const r = revisarBase(join(datos, 'kiosquito.db'));
verificar(r.problemas.length === 0, `la base queda sana (${r.ventas.length} ventas${r.problemas.length ? `; ${r.problemas.join('; ')}` : ''})`);

if (fallas.length > 0) {
  console.error(`\n${fallas.length} fallas. Datos conservados en ${datos}`);
  process.exit(1);
}
console.log('\nDisco lleno: OK');
rmSync(datos, { recursive: true, force: true });
rmSync(pendrive, { recursive: true, force: true });
