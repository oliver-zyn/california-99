import { expect, type Page } from '@playwright/test';
import { apertar, comecouAFase, naTela, quadros, test } from './base';

/** Graus entre a direção da câmera e a da calçada. Positivo é para a direita da tela. */
const giro = (p: Page) =>
  p.evaluate(() => {
    const e = window.__jogo!.jogo.camera!.three.matrixWorld.elements;
    return (Math.atan2(e[8]!, -e[10]!) * 180) / Math.PI;
  });
const preso = (p: Page) => p.evaluate(() => document.pointerLockElement !== null);
const pausa = (p: Page) => p.getByRole('dialog', { name: 'Pausa' });

test('na calçada, o clique prende o mouse, movê-lo gira a câmera e perder a captura pausa', async ({ jogo: p }) => {
  await p.goto('/?fase=calcada&semente=3&quieto=1');
  await naTela(p, 'fase');
  await quadros(p, 10);
  // Sem clique o mouse é só o mouse.
  await p.mouse.move(300, 300);
  await p.mouse.move(500, 300);
  await quadros(p, 5);
  expect(Math.abs(await giro(p))).toBeLessThan(8);
  await p.mouse.click(500, 300);
  await expect.poll(() => preso(p)).toBe(true);
  for (let i = 1; i <= 10; i++) await p.mouse.move(500 + i * 25, 300);
  await expect.poll(() => giro(p)).toBeGreaterThan(20);

  // O Esc do navegador só solta o ponteiro.
  await p.evaluate(() => document.exitPointerLock());
  await expect(pausa(p)).toBeVisible();
  expect(await preso(p)).toBe(false);
  // Com o mouse no botão, continuar prende de novo.
  await p.getByRole('button', { name: 'Continuar' }).click();
  await expect(pausa(p)).toBeHidden();
  await expect.poll(async () => {
    if (!(await preso(p))) await p.mouse.click(500, 300);
    return preso(p);
  }, { intervals: [500] }).toBe(true);
  await apertar(p, 'KeyP');
  await expect(pausa(p)).toBeVisible();
  await expect.poll(() => preso(p)).toBe(false);
});

test('recusa do navegador em prender o mouse não vira erro, e o clique seguinte resolve', async ({ jogo: p }) => {
  await p.addInitScript(() => {
    const pedir = Element.prototype.requestPointerLock;
    let vezes = 0;
    Element.prototype.requestPointerLock = function (...a) {
      return vezes++ ? pedir.apply(this, a) : Promise.reject(new DOMException('cedo demais', 'SecurityError'));
    };
  });
  await p.goto('/?fase=calcada&semente=3&quieto=1');
  await naTela(p, 'fase');
  await quadros(p, 10);
  await p.mouse.click(400, 300);
  await quadros(p, 10);
  expect(await preso(p)).toBe(false);
  await expect(pausa(p)).toBeHidden();
  await p.mouse.click(400, 300);
  await expect.poll(() => preso(p)).toBe(true);
});

test('a pausa mostra os controles da fase e guarda a sensibilidade e o eixo invertido', async ({ jogo: p }) => {
  await p.goto('/?fase=calcada&semente=3&quieto=1');
  await naTela(p, 'fase');
  await apertar(p, 'Escape');
  await expect(pausa(p)).toBeVisible();
  await pausa(p).getByRole('button', { name: 'Controles' }).click();
  const tabela = pausa(p).getByRole('table');
  for (const texto of ['CORRER', 'EMPURRAR', 'APERTE SEM PARAR', 'PAUSA']) await expect(tabela).toContainText(texto);
  await expect(tabela).toContainText('ESPAÇO');

  const barra = p.getByLabel('Sensibilidade da câmera');
  await expect(barra).toHaveValue('50');
  await barra.fill('80');
  const inverter = pausa(p).getByRole('switch', { name: /inverter/i });
  await inverter.click();
  await expect(inverter).toHaveAttribute('aria-checked', 'true');
  // Voltar dos controles não sai da pausa.
  await apertar(p, 'Escape');
  await expect(tabela).toBeHidden();
  await expect(pausa(p)).toBeVisible();

  // Outra carga da página, numa fase leve de desenhar.
  await p.goto('/?fase=exemplo&quieto=1');
  await naTela(p, 'fase');
  expect(await p.evaluate(() => [window.__jogo!.jogo.olhar.sensibilidade, window.__jogo!.jogo.olhar.inverterY])).toEqual([0.8, true]);
  await apertar(p, 'Escape');
  await pausa(p).getByRole('button', { name: 'Controles' }).click();
  await expect(barra).toHaveValue('80');
  await expect(inverter).toHaveAttribute('aria-checked', 'true');
});

test('os controles da pausa andam pelo teclado', async ({ jogo: p }) => {
  await p.goto('/?fase=exemplo&quieto=1');
  await naTela(p, 'fase');
  await apertar(p, 'Escape');
  await pausa(p).getByRole('button', { name: 'Controles' }).focus();
  await apertar(p, 'Enter');
  const barra = p.getByLabel('Sensibilidade da câmera');
  await expect(barra).toBeFocused();
  await apertar(p, 'ArrowRight');
  await expect(barra).toHaveValue('60');
  await apertar(p, 'ArrowDown');
  await expect(pausa(p).getByRole('switch', { name: /inverter/i })).toBeFocused();
  await apertar(p, 'ArrowDown');
  await apertar(p, 'Enter');
  await expect(pausa(p).getByRole('button', { name: 'Continuar' })).toBeVisible();
});

test('a cinemática da abertura se pula com a tecla, e segurá-la não faz o personagem pular', async ({ jogo: p }) => {
  await p.goto('/?fase=calcada&semente=3');
  await comecouAFase(p);
  const cena = () => p.evaluate(() => ({ ativa: window.__jogo!.jogo.cinema!.ativa, y: (window.__jogo!.estado()['posicao'] as number[])[1]! }));
  // A cena só corre depois que o cubo do carregamento se abre. De 12 em 12 passos, só os últimos quatro são desenhados.
  await p.evaluate(() => {
    const j = window.__jogo!;
    for (let i = 0; i < 50 && j.jogo.cinema!.tempo < 0.6; i++) j.avancar(12);
  });
  expect((await cena()).ativa).toBe(true);
  await p.keyboard.down('Space');
  await p.evaluate(() => window.__jogo!.avancar(2));
  expect((await cena()).ativa).toBe(false);
  await p.evaluate(() => window.__jogo!.avancar(12));
  expect((await cena()).y).toBeLessThan(0.05);
  await p.keyboard.up('Space');
  await p.evaluate(() => window.__jogo!.avancar(2));
  await p.keyboard.down('Space');
  await p.evaluate(() => window.__jogo!.avancar(12));
  expect((await cena()).y).toBeGreaterThan(0.2);
});
