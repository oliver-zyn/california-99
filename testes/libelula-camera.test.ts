import { Vector3 } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { sortearPercurso } from '../src/fases/libelula/percurso';
import { CEU, Trajeto } from '../src/fases/libelula/trajeto';
import { PASSO } from '../src/motor/laco';
import { espiarCamera } from './libelula-apoio';
import { correr } from './robo';

afterEach(() => vi.restoreAllMocks());

describe('câmera da libélula', () => {
  it.each([1, 7, 12])('semente %i: cada corte dura, nada pula por um quadro e a lente não entra em parede', async semente => {
    const camera = espiarCamera();
    const { solidos } = sortearPercurso(new Trajeto(semente), semente);
    const t = new Trajeto(semente);
    const [rel, antes, olha, olhava, p, fora] = Array.from({ length: 6 }, () => new Vector3()) as [Vector3, Vector3, Vector3, Vector3, Vector3, Vector3];
    const saltos: number[] = [];
    const dentro: string[] = [];
    let s = 0;
    await correr('libelula', semente, (passo, { fase, personagem }) => {
      fase.desenhar(1, PASSO);
      const c = camera().three;
      rel.copy(c.position).sub(personagem.raiz.position);
      c.getWorldDirection(olha);
      // Parada na nave-mãe e na máquina, é a libélula que se afasta: ali vale o quanto a própria câmera andou.
      if (passo > 0 && (rel.distanceTo(antes) > 1.2 || olha.angleTo(olhava) > 0.2)) saltos.push(passo);
      antes.copy(rel);
      olhava.copy(olha);
      while (t.ponto(s + 1, 0, 0, p).distanceTo(personagem.raiz.position) < t.ponto(s, 0, 0, fora).distanceTo(personagem.raiz.position)) s++;
      // Só na cidade: no céu a câmera parada fica longe de quem voa.
      if (s < CEU) {
        const d = solidos.menor(c.position, s, fora);
        if (d < 0.12) dentro.push(`s ${s} a ${d.toFixed(2)} m`);
      }
      return fase.piloto();
    });
    // Primeiro e último quadro de cada corte: entre um e outro, pelo menos meio segundo.
    const curtos = saltos.filter((passo, i) => i > 0 && passo - saltos[i - 1]! < 30);
    expect(curtos).toEqual([]);
    expect(saltos.length).toBeGreaterThan(8);
    expect(saltos.length).toBeLessThan(26);
    expect(dentro).toEqual([]);
  });

  it('da abertura para o voo a câmera desliza, sem pulo', async () => {
    const camera = espiarCamera();
    const [rel, antes] = [new Vector3(), new Vector3()];
    let maior = 0;
    await correr('libelula', 7, (passo, { fase, personagem }) => {
      if (passo > 480) return fase.piloto();
      fase.desenhar(1, PASSO);
      rel.copy(camera().three.position).sub(personagem.raiz.position);
      if (passo > 300) maior = Math.max(maior, rel.distanceTo(antes));
      antes.copy(rel);
      return fase.piloto();
    }, { quieto: false });
    expect(maior).toBeLessThan(0.08);
  });
});
