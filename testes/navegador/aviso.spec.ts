import { expect, type Page } from '@playwright/test';
import { naTela, quadros, test } from './base';

test.use({ fecharAviso: false });

/** Nome que o navegador dá a quem desenha, trocado antes de a página abrir. */
const desenhista = (p: Page, nome: string) =>
  p.addInitScript(nome => {
    const { getParameter } = WebGL2RenderingContext.prototype;
    WebGL2RenderingContext.prototype.getParameter = function (qual) {
      // 37446 é UNMASKED_RENDERER_WEBGL.
      return qual === 37446 ? nome : (getParameter.call(this, qual) as unknown);
    };
  }, nome);
const comPlaca = (p: Page) => desenhista(p, 'ANGLE (NVIDIA, NVIDIA GeForce RTX 2060 Direct3D11)');
const porSoftware = (p: Page) => desenhista(p, 'ANGLE (Microsoft, Microsoft Basic Render Driver Direct3D11)');

const aviso = (p: Page) => p.getByRole('alertdialog');
const abrir = (p: Page) => p.getByRole('button', { name: 'Abrir mesmo assim' });

function pedidosDeModelos(p: Page): string[] {
  const pedidos: string[] = [];
  p.on('request', r => r.url().includes('/modelos/') && pedidos.push(r.url()));
  return pedidos;
}

/** Cabe sem rolar, para os lados e para baixo. */
const cabe = async (p: Page) => {
  const { width, height } = p.viewportSize()!;
  const medida = await aviso(p).evaluate(e => ({ l: e.scrollWidth, a: e.scrollHeight, pagina: document.documentElement.scrollWidth }));
  expect(medida.l).toBeLessThanOrEqual(width);
  expect(medida.pagina).toBeLessThanOrEqual(width);
  expect(medida.a).toBeLessThanOrEqual(height);
  await expect(abrir(p)).toBeInViewport({ ratio: 1 });
};

/** A abertura do jogo começa e continua: o aperto que fechou o aviso não a pulou. */
const chegaNaAbertura = async (p: Page) => {
  await naTela(p, 'subida');
  await expect(aviso(p)).toHaveCount(0);
  await quadros(p, 10);
  await naTela(p, 'subida');
};

for (const [nome, viewport] of [
  ['em pé', { width: 360, height: 640 }],
  ['deitado', { width: 640, height: 360 }],
] as const) {
  test.describe(`celular ${nome}`, () => {
    test.use({ viewport, hasTouch: true, isMobile: true });

    test('vê o aviso inteiro e não baixa modelo antes de tocar', async ({ jogo: p }) => {
      await porSoftware(p);
      const pedidos = pedidosDeModelos(p);
      await p.goto('/?semente=3');
      await expect(aviso(p)).toHaveAccessibleName('Feito para jogar no computador');
      await expect(aviso(p)).toHaveAccessibleDescription(/teclado/);
      await cabe(p);
      await p.waitForLoadState('networkidle');
      expect(pedidos).toEqual([]);
      await abrir(p).tap();
      await chegaNaAbertura(p);
      expect(pedidos.length).toBeGreaterThan(0);
    });
  });
}

for (const tecla of ['Enter', 'Space']) {
  test(`sem aceleração gráfica o jogo avisa e abre com ${tecla}`, async ({ jogo: p }) => {
    await porSoftware(p);
    await p.goto('/?semente=3');
    await expect(aviso(p)).toHaveAccessibleName('Sem aceleração gráfica');
    await expect(aviso(p)).toHaveAccessibleDescription(/Configurações > Sistema/);
    await expect(abrir(p)).toBeFocused();
    // Clicar fora do botão não pode deixar o teclado sem ele.
    await p.mouse.click(5, 5);
    await expect(abrir(p)).toBeFocused();
    await p.keyboard.press(tecla);
    await chegaNaAbertura(p);
  });
}

test('o aviso abre com clique e com o A do controle, ao soltar', async ({ jogo: p }) => {
  await porSoftware(p);
  await p.goto('/?semente=3');
  await abrir(p).click();
  await chegaNaAbertura(p);

  await p.addInitScript(() => {
    const botoes = Array.from({ length: 17 }, () => ({ pressed: false, value: 0 }));
    const controle = { axes: [0, 0, 0, 0], buttons: botoes, connected: true, mapping: 'standard' };
    navigator.getGamepads = () => [controle as unknown as Gamepad];
    Object.assign(window, { a: botoes[0] });
    botoes[0]!.pressed = true;
  });
  const a = (sim: boolean) => p.evaluate(sim => ((window as unknown as { a: { pressed: boolean } }).a.pressed = sim), sim);
  await p.reload();
  await expect(aviso(p)).toBeVisible();
  // Um A que já vinha apertado não vale.
  await quadros(p);
  await a(false);
  await quadros(p);
  await expect(aviso(p)).toBeVisible();
  await a(true);
  await quadros(p);
  await expect(aviso(p)).toBeVisible();
  await a(false);
  await chegaNaAbertura(p);
});

test('com placa de vídeo não há aviso', async ({ jogo: p }) => {
  await comPlaca(p);
  await p.goto('/?semente=3');
  await naTela(p, 'subida');
  await expect(aviso(p)).toHaveCount(0);
});

test('sem WebGL a falha ensina a ligar a aceleração', async ({ page: p }) => {
  await p.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = new Proxy(HTMLCanvasElement.prototype.getContext, {
      apply: (original, tela, args) => (String(args[0]).startsWith('webgl') ? null : (Reflect.apply(original, tela, args) as unknown)),
    });
  });
  await p.goto('/?semente=3');
  const falha = p.getByRole('alert');
  await expect(falha).toContainText('O jogo não abriu');
  await expect(falha).toContainText('Configurações > Sistema');
  await expect(falha).toBeInViewport({ ratio: 1 });
});
