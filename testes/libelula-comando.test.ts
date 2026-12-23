import { Vector3 } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PASSO } from '../src/motor/laco';
import { PAINEL_NULO } from '../src/motor/painel/painel';
import { Placar } from '../src/motor/placar';
import { espiarCamera, espiarVoo } from './libelula-apoio';
import { correr } from './robo';

afterEach(() => vi.restoreAllMocks());

describe('comando e câmera da libélula', () => {
  it('um toque no botão de olhar para trás não troca o lado do comando com a câmera ainda de costas', async () => {
    const [camera, voo] = [espiarCamera(), espiarVoo()];
    const direita = new Vector3();
    const comeco = new Vector3();
    let toque = -1;
    let andou = 0;
    await correr('libelula', 3, (passo, { fase, personagem }) => {
      if (toque < 0 && passo && voo().s > 640) toque = passo;
      if (toque < 0) return fase.piloto();
      fase.desenhar(1, PASSO);
      const n = passo - toque;
      if (n === 0) return { acao: true };
      if (n === 8) {
        comeco.copy(personagem.raiz.position);
        direita.setFromMatrixColumn(camera().three.matrixWorld, 0);
      }
      if (n === 22) andou = personagem.raiz.position.clone().sub(comeco).dot(direita);
      return n <= 22 ? { x: 1 } : fase.piloto();
    });
    expect(andou).toBeGreaterThan(1);
  });

  it('com a câmera chamada para a frente, o lado segurado continua o mesmo; solto e apertado de novo, segue a tela', async () => {
    const [camera, voo] = [espiarCamera(), espiarVoo()];
    const lados: number[] = [];
    let direita = 0;
    let toque = -1;
    await correr('libelula', 3, (passo, { fase }) => {
      if (toque < 0 && passo && voo().s > 640) toque = passo;
      const n = passo - toque;
      if (toque < 0 || n > 200) return fase.piloto();
      if (n === 45 || n === 175) lados.push(voo().vu);
      if (n === 175) {
        fase.desenhar(1, PASSO);
        // `u` cresce para +X quando o corredor vai para +Z: de frente, a direita da tela aponta para lá.
        direita = new Vector3().setFromMatrixColumn(camera().three.matrixWorld, 0).x;
      }
      return { acao: true, x: n < 72 || n > 95 ? 1 : 0 };
    });
    // `u` cresce para a esquerda de quem voa.
    expect(lados[0]).toBeLessThan(-8);
    expect(lados[1]).toBeGreaterThan(8);
    expect(direita).toBeGreaterThan(0.5);
  });

  it('raspar num balão vale 100 pontos', async () => {
    const bonus = vi.spyOn(PAINEL_NULO, 'bonus');
    const somar = vi.spyOn(Placar.prototype, 'somar');
    await correr('libelula', 7);
    const raspoes = bonus.mock.calls.filter(([texto]) => texto === 'CLOSE CALL +100').length;
    expect(raspoes).toBeGreaterThan(0);
    expect(somar.mock.calls.filter(([pontos]) => pontos === 100)).toHaveLength(raspoes);
  });
});
