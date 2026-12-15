/**
 * npm run admin -- crear <usuario>       crea un administrador del panel
 * npm run admin -- contrasena <usuario>  le cambia la contraseña
 * La contraseña se pide por consola (o en la variable CONTRASENA_ADMIN, para automatizar).
 */
import readline from 'readline/promises';

import { crearHash } from '../src/contrasenas.js';
import { crearPool, migrar } from '../src/db.js';
import { registrarEvento } from '../src/servicio.js';

const [accion, usuario] = process.argv.slice(2);
if (!['crear', 'contrasena'].includes(accion ?? '') || !usuario || !/^[a-z0-9._-]{3,40}$/i.test(usuario)) {
  console.error('Uso: npm run admin -- crear|contrasena <usuario>   (usuario: 3 a 40 letras, números, . _ -)');
  process.exit(1);
}

async function pedirContrasena(): Promise<string> {
  if (process.env.CONTRASENA_ADMIN) return process.env.CONTRASENA_ADMIN;
  const consola = readline.createInterface({ input: process.stdin, output: process.stdout });
  const una = await consola.question('Contraseña (12 caracteres o más): ');
  const otra = await consola.question('Repetila: ');
  consola.close();
  if (una !== otra) throw new Error('Las contraseñas no coinciden');
  return una;
}

const contrasena = await pedirContrasena();
if (contrasena.length < 12) throw new Error('La contraseña tiene que tener al menos 12 caracteres');
const pool = crearPool(process.env.DATABASE_URL ?? '');
await migrar(pool);
const hash = await crearHash(contrasena);
const resultado =
  accion === 'crear'
    ? await pool.query('INSERT INTO administradores (usuario, hash_contrasena) VALUES ($1, $2) ON CONFLICT DO NOTHING', [usuario, hash])
    : await pool.query('UPDATE administradores SET hash_contrasena = $2 WHERE usuario = $1', [usuario, hash]);
if (resultado.rowCount !== 1) {
  console.error(accion === 'crear' ? 'Ese usuario ya existe.' : 'Ese usuario no existe.');
  process.exitCode = 1;
} else {
  await registrarEvento(pool, 'consola', accion === 'crear' ? 'ADMIN_CREADO' : 'ADMIN_CONTRASENA', { usuario });
  console.log(accion === 'crear' ? `Administrador ${usuario} creado.` : `Contraseña de ${usuario} cambiada.`);
}
await pool.end();
