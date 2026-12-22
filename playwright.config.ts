import { defineConfig } from '@playwright/test';
import { ENDERECO, ENDERECO_PUBLICADO, PORTA } from './testes/navegador/portas';

export default defineConfig({
  testDir: 'testes/navegador',
  timeout: 180_000,
  expect: { timeout: 30_000 },
  fullyParallel: true,
  workers: 2,
  reporter: [['list']],
  use: {
    baseURL: ENDERECO,
    channel: 'chrome',
    viewport: { width: 640, height: 480 },
    launchOptions: {
      // No CI não há placa de vídeo. `CI=1 npm run test:e2e` repete aqui as mesmas condições.
      args: [
        ...(process.env['CI'] ? ['--use-angle=swiftshader'] : ['--enable-gpu', '--ignore-gpu-blocklist']),
        '--enable-unsafe-swiftshader',
        '--autoplay-policy=no-user-gesture-required',
      ],
    },
  },
  // Um servidor já aberto pode ser o de outra cópia do projeto: porta ocupada é erro.
  webServer: [
    { command: `npx vite --port ${PORTA} --strictPort`, url: ENDERECO, reuseExistingServer: false },
    { command: `npx vite preview --port ${PORTA + 1} --strictPort`, url: ENDERECO_PUBLICADO, reuseExistingServer: false },
  ],
});
