import { Vector3 } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CENAS, SILHUETAS } from '../src/fases/libelula/cenas';
import { Libelula } from '../src/fases/libelula/libelula';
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

  it('com a alavanca segurada no corte, a libélula continua para o mesmo lado; solta e apertada, segue a tela nova', async () => {
    const voo = espiarVoo();
    const { s0 } = CENAS[1]!;
    const lados: number[] = [];
    await correr('libelula', 3, (passo, { fase }) => {
      const s = passo ? voo().s : 0;
      if (s < s0 - 4 || s > s0 + 45) return fase.piloto();
      if (s < s0 + 9) {
        if (s > s0 + 8) lados.push(voo().vu);
        return { x: 1 };
      }
      if (s < s0 + 25) return {};
      if (s > s0 + 40) lados.push(voo().vu);
      return { x: 1 };
    });
    // `u` cresce para a esquerda de quem voa.
    expect(lados[0]).toBeLessThan(-8);
    expect(lados.at(-1)).toBeGreaterThan(2);
  });

  it('na sombra do clipe o grupo vira silhueta e depois volta à luz; raspar num balão vale 100 pontos', async () => {
    const voo = espiarVoo();
    const claro = { antes: 0, dentro: [] as number[], depois: 0 };
    const atualizar = Libelula.prototype.atualizar;
    vi.spyOn(Libelula.prototype, 'atualizar').mockImplementation(function (this: Libelula, ...a) {
      atualizar.apply(this, a);
      const s = voo()?.s ?? 0;
      if (s < SILHUETAS[0]![0]) claro.antes = this.claro.value;
      SILHUETAS.forEach(([s0, s1], i) => {
        if (s > s0 && s < s1) claro.dentro[i] = this.claro.value;
      });
      if (s > SILHUETAS[0]![1] + 60 && !claro.depois) claro.depois = this.claro.value;
    });
    const bonus = vi.spyOn(PAINEL_NULO, 'bonus');
    const somar = vi.spyOn(Placar.prototype, 'somar');
    await correr('libelula', 7);
    expect(claro.antes).toBeCloseTo(1, 1);
    for (const c of claro.dentro) expect(c).toBeLessThan(0.3);
    expect(claro.dentro).toHaveLength(SILHUETAS.length);
    expect(claro.depois).toBeGreaterThan(0.8);
    const raspoes = bonus.mock.calls.filter(([texto]) => texto === 'CLOSE CALL +100').length;
    expect(raspoes).toBeGreaterThan(0);
    expect(somar.mock.calls.filter(([pontos]) => pontos === 100)).toHaveLength(raspoes);
  });
});
