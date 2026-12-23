import { Vector3 } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CameraDeVoo, DE_COSTAS } from '../src/fases/libelula/camera';
import { sortearPercurso } from '../src/fases/libelula/percurso';
import { CEU, Trajeto } from '../src/fases/libelula/trajeto';
import { CameraJogo } from '../src/motor/camera';
import { PASSO } from '../src/motor/laco';
import { espiarCamera } from './libelula-apoio';
import { correr } from './robo';
import { montarFase } from './taxa';

afterEach(() => vi.restoreAllMocks());

describe('câmera da libélula', () => {
  it('depois do corte, com parede atrás, o primeiro quadro já nasce na frente da parede', () => {
    const [tela, camera] = [new CameraDeVoo(), new CameraJogo()];
    const alvo = new Vector3(0, 50, 0);
    // Parede a 2 m das costas de quem voa para +Z.
    const livre = (p: Vector3) => p.z + 2;
    const quadro = () => {
      tela.mirar(camera, alvo, 0, 0, DE_COSTAS, { livre }, PASSO);
      return camera.three.position.z;
    };
    tela.cortar(0);
    const primeiro = quadro();
    expect(livre(camera.three.position)).toBeGreaterThan(0.5);
    for (let i = 0; i < 30; i++) expect(quadro()).toBeCloseTo(primeiro, 2);
  });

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
    // Entre um corte e outro, pelo menos meio segundo.
    const curtos = saltos.filter((passo, i) => i > 0 && passo - saltos[i - 1]! < 30);
    expect(curtos).toEqual([]);
    // Entrar na nave-mãe, voltar às costas, a máquina e os dois da despedida.
    expect(saltos.length).toBeGreaterThanOrEqual(5);
    expect(saltos.length).toBeLessThan(8);
    expect(dentro).toEqual([]);
  });

  it.each(['assistida', 'pulada'])('a abertura %s acaba com a câmera atrás dela e com o voo já no caminho', async como => {
    const partida = await montarFase('libelula', 7, () => ({ acao: como === 'pulada' && partida.cinema.tempo > 0.6 }));
    const { laco, cinema, camera, personagem, encerrar } = partida;
    while (cinema.ativa) laco.quadro(1 / 60);
    const [onde, antes, olha] = [new Vector3(), new Vector3(), new Vector3()];
    for (let i = 0; i < 60; i++) {
      laco.quadro(1 / 60);
      onde.copy(camera.three.position).sub(personagem.raiz.position);
      camera.three.getWorldDirection(olha);
      expect(olha.z).toBeGreaterThan(0.9);
      expect(onde.z).toBeLessThan(-2);
      if (i) expect(onde.distanceTo(antes)).toBeLessThan(0.08);
      antes.copy(onde);
    }
    encerrar();
  });
});
