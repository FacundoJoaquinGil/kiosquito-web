/** npm run migrar: aplica las migraciones pendientes (el servidor también lo hace al arrancar). */
import { crearPool, migrar } from '../src/db.js';

const url = process.env.DATABASE_URL;
if (!url) throw new Error('Falta DATABASE_URL');
const pool = crearPool(url);
const aplicadas = await migrar(pool);
console.log(aplicadas.length > 0 ? `Aplicadas: ${aplicadas.join(', ')}` : 'La base ya estaba al día.');
await pool.end();
