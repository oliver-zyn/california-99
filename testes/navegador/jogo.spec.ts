import { expect, test as base, type Page } from '@playwright/test';

/** Toda página dos testes falha se o console tiver erro. */
const test = base.extend<{ jogo: Page }>({
  jogo: async ({ page }, usar) => {
    const erros: string[] = [];
    page.on('console', m => m.type() === 'error' && erros.push(m.text()));
    page.on('pageerror', e => erros.push(String(e)));
    await usar(page);
    expect(erros).toEqual([]);
  },
});

const estado = (p: Page) => p.evaluate(() => window.__jogo!.estado());
const naTela = (p: Page, tela: string) =>
  expect.poll(() => p.evaluate(() => window.__jogo?.estado()['tela']), { timeout: 60_000 }).toBe(tela);
const comecouAFase = async (p: Page) => {
  await naTela(p, 'fase');
  await p.evaluate(() => window.__jogo!.parar(true));
};
/** Piloto da fase até a tela mudar, desenhando de vez em quando. */
const pilotarAteOFim = (p: Page) =>
  p.evaluate(() => {
    const j = window.__jogo!;
    j.piloto(true);
    for (let i = 0; i < 160 && j.estado()['tela'] === 'fase'; i++) j.avancar(60);
    j.piloto(false);
    j.parar(false);
    return j.estado();
  });

test('do carregamento ao NEXT GAME? com o teclado', async ({ jogo: p }) => {
  await p.goto('/?quieto=1&semente=3');
  await naTela(p, 'subida');
  await p.keyboard.press('Enter', { delay: 60 });
  await naTela(p, 'titulo');
  await p.waitForTimeout(400);
  await p.keyboard.press('Enter', { delay: 60 });
  await naTela(p, 'selecao');
  await p.waitForTimeout(400);
  await p.keyboard.press('ArrowRight', { delay: 60 });
  await expect(p.getByRole('status').first()).toContainText('buck');
  await p.waitForTimeout(700);
  await p.keyboard.press('Enter', { delay: 60 });
  await comecouAFase(p);
  expect((await estado(p))['fase']).toBe('neve');

  // Tecla de verdade vira a prancha: direita da tela é X menor.
  const correrCom = async (tecla: string) => {
    await p.keyboard.down(tecla);
    const x = await p.evaluate(() => {
      const j = window.__jogo!;
      const x0 = (j.estado()['posicao'] as number[])[0]!;
      j.avancar(70);
      return (j.estado()['posicao'] as number[])[0]! - x0;
    });
    await p.keyboard.up(tecla);
    return x;
  };
  await p.evaluate(() => window.__jogo!.avancar(120));
  const direita = await correrCom('ArrowRight');
  expect(direita).toBeLessThan(-2);
  expect(await correrCom('ArrowLeft')).toBeGreaterThan(direita + 1);

  const fim = await pilotarAteOFim(p);
  expect(fim['tela']).toBe('fim');
  expect(fim['pontos']).toBeGreaterThan(0);
  await p.waitForTimeout(1500);
  await p.keyboard.press('Enter', { delay: 60 });
  await naTela(p, 'proxima');
  await p.waitForTimeout(400);
  await p.keyboard.press('Enter', { delay: 60 });
  await naTela(p, 'selecao');
});

test('do título ao fim com o controle', async ({ jogo: p }) => {
  await p.addInitScript(() => {
    const botoes = Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 }));
    const controle = { axes: [0, 0, 0, 0], buttons: botoes, connected: true, id: 'simulado', index: 0, mapping: 'standard', timestamp: 0 };
    navigator.getGamepads = () => [controle as unknown as Gamepad, null, null, null];
    Object.assign(window, { controle });
  });
  const botao = async (n: number) => {
    const por = (sim: boolean) =>
      p.evaluate(([n, sim]) => {
        const { controle } = window as unknown as { controle: { buttons: { pressed: boolean; value: number }[] } };
        Object.assign(controle.buttons[n as number]!, { pressed: sim, value: Number(sim) });
      }, [n, sim] as const);
    await por(true);
    await p.waitForTimeout(120);
    await por(false);
    await p.waitForTimeout(120);
  };
  const eixo = (x: number) =>
    p.evaluate(x => ((window as unknown as { controle: { axes: number[] } }).controle.axes[0] = x), x);

  await p.goto('/?quieto=1&semente=4');
  await naTela(p, 'subida');
  await botao(0);
  await naTela(p, 'titulo');
  await p.waitForTimeout(400);
  await botao(0);
  await naTela(p, 'selecao');
  await p.waitForTimeout(400);
  await botao(0);
  await comecouAFase(p);
  await p.evaluate(() => window.__jogo!.avancar(120));
  await eixo(1);
  const x = await p.evaluate(() => {
    const j = window.__jogo!;
    const x0 = (j.estado()['posicao'] as number[])[0]!;
    j.avancar(70);
    return (j.estado()['posicao'] as number[])[0]! - x0;
  });
  expect(x).toBeLessThan(-2);
  await eixo(0);

  await p.evaluate(() => window.__jogo!.parar(false));
  await botao(9);
  await expect(p.getByRole('dialog', { name: 'Pausa' })).toBeVisible();
  await botao(0);
  await expect(p.getByRole('dialog', { name: 'Pausa' })).toBeHidden();
  await p.evaluate(() => window.__jogo!.parar(true));
  expect((await pilotarAteOFim(p))['tela']).toBe('fim');
  await p.waitForTimeout(1500);
  await botao(0);
  await naTela(p, 'proxima');
});

test('a pausa guarda volume e música do jogador', async ({ jogo: p }) => {
  await p.goto('/?fase=exemplo&quieto=1');
  await naTela(p, 'fase');
  await p.keyboard.press('Escape', { delay: 60 });
  const pausa = p.getByRole('dialog', { name: 'Pausa' });
  await expect(pausa).toBeVisible();
  const parado = (await estado(p))['posicao'];
  await p.waitForTimeout(300);
  expect((await estado(p))['posicao']).toEqual(parado);

  await p.getByLabel('Volume: música').fill('25');
  await p.locator('input[type=file]').setInputFiles({ name: 'minha faixa.mp3', mimeType: 'audio/mpeg', buffer: Buffer.from('ID3teste') });
  await expect(pausa.getByText('minha faixa.mp3')).toBeVisible();

  await p.reload();
  await naTela(p, 'fase');
  await p.keyboard.press('Escape', { delay: 60 });
  await expect(pausa.getByText('minha faixa.mp3')).toBeVisible();
  await expect(p.getByLabel('Volume: música')).toHaveValue('25');
  await p.getByRole('button', { name: 'Tirar arquivo' }).click();
  await expect(pausa.getByText('minha faixa.mp3')).toBeHidden();
  await p.getByRole('button', { name: 'Continuar' }).click();
  await expect(pausa).toBeHidden();
});

test('perder o foco ao sair da fase não deixa a pausa presa no menu', async ({ jogo: p }) => {
  await p.goto('/?fase=exemplo&quieto=1');
  await naTela(p, 'fase');
  const pausados = await p.evaluate(() => {
    const { jogo } = window.__jogo!;
    dispatchEvent(new Event('blur'));
    const comFoco = jogo.pausado;
    document.querySelector<HTMLElement>('button[aria-label="Sair para o menu" i]')!.click();
    dispatchEvent(new Event('blur'));
    return [comFoco, jogo.pausado];
  });
  expect(pausados).toEqual([true, false]);
});

test('sem vida, o jogo acaba', async ({ jogo: p }) => {
  await p.goto('/?fase=neve&semente=2&quieto=1');
  await comecouAFase(p);
  const fim = await p.evaluate(() => {
    const j = window.__jogo!;
    j.jogo.placar.vida = 0.05;
    // Sem virar nem desviar, a primeira batida forte acaba com o jogo.
    j.piloto({ y: 1 });
    for (let i = 0; i < 120 && j.estado()['tela'] === 'fase'; i++) j.avancar(60);
    return j.estado();
  });
  expect(fim).toMatchObject({ tela: 'fim', vida: 0 });
});

test('a versão publicada abre sem as ferramentas de teste', async ({ jogo: p }) => {
  let bytes = 0;
  p.on('response', async r => {
    bytes += Number(r.headers()['content-length'] ?? 0);
  });
  await p.goto('http://localhost:3238/?quieto=1');
  await expect(p.locator('#jogo')).toHaveAttribute('data-tela', 'titulo', { timeout: 60_000 });
  expect(await p.evaluate(() => window.__jogo)).toBeUndefined();
  expect(bytes).toBeLessThan(5_000_000);
});
