/**
 * PostgreSQL temporal para pruebas: crea un clúster en una carpeta temporal, lo levanta en un
 * puerto libre y lo borra al terminar. Lo usan las pruebas del servidor y la prueba de punta a
 * punta de la app. Si hay DATABASE_URL_PRUEBAS, usa esa base en lugar de crear un clúster.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, chownSync, existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import net from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

function binarios() {
  try {
    return execFileSync('pg_config', ['--bindir'], { encoding: 'utf8' }).trim();
  } catch {
    const base = '/usr/lib/postgresql';
    const versiones = existsSync(base) ? readdirSync(base).sort((a, b) => Number(b) - Number(a)) : [];
    if (versiones.length === 0) throw new Error('No se encontró PostgreSQL (initdb). Instalalo o definí DATABASE_URL_PRUEBAS.');
    return join(base, versiones[0], 'bin');
  }
}

function puertoLibre() {
  return new Promise((resolver, rechazar) => {
    const servidor = net.createServer();
    servidor.unref();
    servidor.on('error', rechazar);
    servidor.listen(0, '127.0.0.1', () => {
      const { port } = servidor.address();
      servidor.close(() => resolver(port));
    });
  });
}

/** @returns {Promise<{ url: string, detener: () => void }>} */
export async function iniciarPostgres() {
  if (process.env.DATABASE_URL_PRUEBAS) return { url: process.env.DATABASE_URL_PRUEBAS, detener: () => undefined };
  const bin = binarios();
  const carpeta = mkdtempSync(join(tmpdir(), 'kiosquito-pg-'));
  // initdb no corre como root: en contenedores se usa el usuario postgres.
  const comoRoot = typeof process.getuid === 'function' && process.getuid() === 0;
  const correr = (programa, argumentos) => {
    const comando = comoRoot ? ['runuser', ['-u', 'postgres', '--', join(bin, programa), ...argumentos]] : [join(bin, programa), argumentos];
    const r = spawnSync(comando[0], comando[1], { encoding: 'utf8' });
    if (r.status !== 0) throw new Error(`${programa} falló: ${r.stderr || r.stdout}`);
  };
  if (comoRoot) {
    const pg = Number(execFileSync('id', ['-u', 'postgres'], { encoding: 'utf8' }).trim());
    chownSync(carpeta, pg, pg);
    chmodSync(carpeta, 0o700);
  }
  const datos = join(carpeta, 'datos');
  correr('initdb', ['-D', datos, '-U', 'kiosquito', '--auth=trust', '-E', 'UTF8', '--no-locale']);
  const puerto = await puertoLibre();
  correr('pg_ctl', ['-D', datos, '-l', join(carpeta, 'registro.log'), '-w', '-o', `-p ${puerto} -k ${carpeta} -c listen_addresses=127.0.0.1 -c fsync=off`, 'start']);
  return {
    url: `postgres://kiosquito@127.0.0.1:${puerto}/postgres`,
    detener: () => {
      try {
        correr('pg_ctl', ['-D', datos, '-m', 'immediate', 'stop']);
      } finally {
        rmSync(carpeta, { recursive: true, force: true });
      }
    },
  };
}
