import { existsSync, readdirSync } from 'node:fs';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

const PASTA = 'public/modelos';
const modelos = existsSync(PASTA)
  ? readdirSync(PASTA, { recursive: true, encoding: 'utf8' })
      .map(caminho => caminho.replaceAll('\\', '/'))
      .filter(caminho => caminho.endsWith('.glb'))
  : [];

/**
 * O pacote do Rapier traz o WebAssembly escrito em base64 dentro do JavaScript: 4 MB que a página teria de ler
 * e decodificar sozinha. Aqui o texto sai, e `init` passa a receber o módulo já compilado (ver `src/motor/fisica.ts`).
 */
const rapierSemBase64 = (): Plugin => ({
  name: 'rapier-sem-base64',
  enforce: 'pre',
  transform(codigo, id) {
    if (!/rapier3d-compat[\\/]dist[\\/]rapier\.mjs/.test(id)) return null;
    const novo = codigo.replace(
      /function (\w+)\(\)(\{return \w+\(this,void 0,void 0,\(function\*\(\)\{yield \w+\(\{module_or_path:)\w+\.toByteArray\("[\w+/=]+"\)\.buffer/,
      'function $1(modulo)$2modulo',
    );
    if (novo === codigo) throw new Error('O init do Rapier mudou de forma: ajuste rapierSemBase64 em vite.config.ts.');
    return { code: novo, map: null };
  },
});

export default defineConfig({
  base: './',
  define: { __MODELOS__: JSON.stringify(modelos) },
  plugins: [rapierSemBase64()],
  worker: { format: 'es', plugins: () => [rapierSemBase64()] },
  // Pré-empacotado, o Rapier não passaria pelo plugin.
  optimizeDeps: { exclude: ['@dimforge/rapier3d-compat'] },
  build: {
    target: 'es2023',
    chunkSizeWarningLimit: 3000,
  },
  test: {
    include: ['testes/**/*.test.ts'],
    testTimeout: 60_000,
  },
});
