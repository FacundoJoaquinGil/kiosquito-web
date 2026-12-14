import { defineConfig, type Plugin } from 'vitest/config';

/** Carga los archivos .sql como texto, igual que esbuild al compilar. */
function sqlComoTexto(): Plugin {
  return {
    name: 'kiosquito-sql',
    transform(codigo, id) {
      if (!id.endsWith('.sql')) return null;
      return { code: `export default ${JSON.stringify(codigo)};`, map: null };
    },
  };
}

export default defineConfig({
  plugins: [sqlComoTexto()],
  define: { __VERSION_APP__: JSON.stringify('0.0.0-pruebas') },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
    pool: 'forks',
  },
});
