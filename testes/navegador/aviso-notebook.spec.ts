import { expect } from '@playwright/test';
import { naTela, test } from './base';

// `hasTouch` do Playwright tira o mouse. Aqui o navegador tem os dois, com o mouse na frente.
test.use({
  fecharAviso: false,
  launchOptions: async ({ launchOptions }, usar) => {
    const args = [...(launchOptions.args ?? []), '--blink-settings=primaryPointerType=4,availablePointerTypes=6'];
    await usar({ ...launchOptions, args });
  },
});

test('notebook com tela de toque não vê aviso', async ({ jogo: p }) => {
  await p.addInitScript(() => {
    const { getParameter } = WebGL2RenderingContext.prototype;
    WebGL2RenderingContext.prototype.getParameter = function (qual) {
      // 37446 é UNMASKED_RENDERER_WEBGL: uma placa de vídeo, também onde não há nenhuma.
      return qual === 37446 ? 'ANGLE (NVIDIA, NVIDIA GeForce RTX 2060 Direct3D11)' : (getParameter.call(this, qual) as unknown);
    };
  });
  await p.goto('/?semente=3');
  const apontadores = await p.evaluate(() => [matchMedia('(any-pointer: coarse)').matches, matchMedia('(any-pointer: fine)').matches]);
  expect(apontadores).toEqual([true, true]);
  await naTela(p, 'subida');
  await expect(p.getByRole('alertdialog')).toHaveCount(0);
});
