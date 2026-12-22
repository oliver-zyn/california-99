import { existsSync, readdirSync } from 'node:fs';
import { defineConfig } from 'vitest/config';

const PASTA = 'public/modelos';
const modelos = existsSync(PASTA)
  ? readdirSync(PASTA, { recursive: true, encoding: 'utf8' })
      .map(caminho => caminho.replaceAll('\\', '/'))
      .filter(caminho => caminho.endsWith('.glb'))
  : [];

export default defineConfig({
  base: './',
  define: { __MODELOS__: JSON.stringify(modelos) },
  build: {
    target: 'es2023',
    chunkSizeWarningLimit: 3000,
  },
  test: {
    include: ['testes/**/*.test.ts'],
    testTimeout: 60_000,
  },
});
