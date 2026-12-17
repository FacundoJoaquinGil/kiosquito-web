import { describe, expect, it } from 'vitest';

import { ejecutarConsola, leerValores } from '../src/main/platform/consola';

describe('comandos de consola', () => {
  it('cierra la entrada: un comando que lee hasta el final termina enseguida (etapa 11)', async () => {
    if (process.platform === 'win32') return;
    // Igual que PowerShell y wmic con la entrada en una tubería: `cat` espera a que se cierre.
    const inicio = Date.now();
    expect(await ejecutarConsola('cat', [], 5_000)).toBe('');
    expect(Date.now() - inicio).toBeLessThan(2_000);
  });

  it('devuelve null si el comando falla o no existe', async () => {
    expect(await ejecutarConsola('comando-que-no-existe-kiosquito', [], 5_000)).toBeNull();
  });

  it('lee la salida de wmic /value con sus \\r\\r\\n', () => {
    expect(leerValores('\r\r\n\r\r\nFreeSpace=60293058560\r\r\n\r\r\n')).toEqual({ FreeSpace: '60293058560' });
    expect(leerValores('placa=ABC=1\r\ncpu=\r\nbasura\n')).toEqual({ placa: 'ABC=1', cpu: '' });
    expect(leerValores(null)).toEqual({});
  });
});
