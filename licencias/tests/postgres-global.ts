import { iniciarPostgres } from '../scripts/postgres-temporal.mjs';

export default async function () {
  const pg = await iniciarPostgres();
  process.env.KIOSQUITO_PG_PRUEBAS = pg.url;
  return () => pg.detener();
}
