import { defineConfig } from '@playwright/test';

const PORTA = 3237;

export default defineConfig({
  testDir: 'testes/navegador',
  timeout: 180_000,
  expect: { timeout: 30_000 },
  fullyParallel: true,
  workers: 2,
  reporter: [['list']],
  use: {
    baseURL: `http://localhost:${PORTA}`,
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
  webServer: [
    { command: `npx vite --port ${PORTA} --strictPort`, url: `http://localhost:${PORTA}`, reuseExistingServer: !process.env['CI'] },
    { command: `npx vite preview --port ${PORTA + 1} --strictPort`, url: `http://localhost:${PORTA + 1}`, reuseExistingServer: !process.env['CI'] },
  ],
});
