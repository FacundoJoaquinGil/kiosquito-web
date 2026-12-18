import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, expect, it } from 'vitest';

import { repararCola } from '../src/main/platform/archivos-texto';
import { Registro } from '../src/main/platform/registro';

let carpeta: string;
let ruta: string;

beforeEach(() => {
  carpeta = fs.mkdtempSync(path.join(os.tmpdir(), 'kq-texto-'));
  ruta = path.join(carpeta, 'registro.csv');
});

afterEach(() => fs.rmSync(carpeta, { recursive: true, force: true }));

it('un corte de luz deja ceros al final: se recortan y se cierra la línea a medias', () => {
  fs.writeFileSync(ruta, Buffer.concat([Buffer.from('fecha,ms\n2026-12-17,12\n2026-12-17,1'), Buffer.alloc(54)]));
  repararCola(ruta);
  fs.appendFileSync(ruta, '2026-12-18,9\n');
  expect(fs.readFileSync(ruta, 'utf8')).toBe('fecha,ms\n2026-12-17,12\n2026-12-17,1\n2026-12-18,9\n');
});

it('un archivo sano no cambia, y uno inexistente o vacío no da error', () => {
  fs.writeFileSync(ruta, 'a\nb\n');
  repararCola(ruta);
  expect(fs.readFileSync(ruta, 'utf8')).toBe('a\nb\n');
  expect(() => repararCola(path.join(carpeta, 'no-existe.log'))).not.toThrow();
  fs.writeFileSync(ruta, Buffer.alloc(4096));
  repararCola(ruta);
  expect(fs.statSync(ruta).size).toBe(0);
});

it('el registro de la app repara su archivo al empezar la sesión', () => {
  const log = path.join(carpeta, 'kiosquito.log');
  fs.writeFileSync(log, Buffer.concat([Buffer.from('2026-12-17T18:00:00Z INFO Venta\n'), Buffer.alloc(512)]));
  const registro = new Registro(log);
  registro.info('Arranque');
  registro.cerrar();
  const texto = fs.readFileSync(log, 'utf8');
  expect(texto.includes('\0')).toBe(false);
  expect(texto.split('\n').filter(Boolean)).toHaveLength(2);
});
