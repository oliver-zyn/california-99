import { expect, test as base, type Page } from '@playwright/test';

/** O player de verdade precisa de internet, e a rede não pode derrubar um teste: aqui basta a caixa dele. */
export const semYoutube = (p: Page) => p.route(/youtube/, r => r.fulfill({ contentType: 'text/javascript', body: '' }));

/** Toda página dos testes falha se o console tiver erro. */
export const test = base.extend<{ jogo: Page }>({
  jogo: async ({ page }, usar) => {
    const erros: string[] = [];
    page.on('console', m => m.type() === 'error' && erros.push(m.text()));
    page.on('pageerror', e => erros.push(String(e)));
    await semYoutube(page);
    await usar(page);
    expect(erros).toEqual([]);
  },
});

export const estado = (p: Page) => p.evaluate(() => window.__jogo!.estado());
export const naTela = (p: Page, tela: string) =>
  expect.poll(() => p.evaluate(() => window.__jogo?.estado()['tela']), { timeout: 60_000 }).toBe(tela);
/**
 * Espera o jogo desenhar e ler a entrada. Sem placa de vídeo, um quadro pode levar mais que um toque de verdade;
 * num monitor de 240 Hz, três quadros cabem entre dois passos do jogo, e o toque passaria sem ser visto.
 */
export const quadros = (p: Page, n = 3) =>
  p.evaluate(
    n =>
      new Promise<void>(pronto => {
        const fim = performance.now() + 60;
        const outro = () => (n-- > 0 || performance.now() < fim ? requestAnimationFrame(outro) : pronto());
        outro();
      }),
    n,
  );
/** A tecla que chega junto com a troca de tela não vale: primeiro a tela aparece. */
export const apertar = async (p: Page, tecla: string) => {
  await quadros(p);
  await p.keyboard.down(tecla);
  await quadros(p);
  await p.keyboard.up(tecla);
  await quadros(p);
};
export const comecouAFase = async (p: Page) => {
  await naTela(p, 'fase');
  await p.evaluate(() => window.__jogo!.parar(true));
};
