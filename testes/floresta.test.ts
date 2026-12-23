import { afterEach, describe, expect, it, vi } from 'vitest';
import { Cenario } from '../src/fases/floresta/cenario';
import { BOCA, CACADOR, LONGE, MATA, Mapa } from '../src/fases/floresta/mapa';
import type { RadarDaMata } from '../src/fases/floresta/radar';
import { PAINEL_NULO } from '../src/motor/painel/painel';
import { correr, semTravar } from './robo';

afterEach(() => void vi.restoreAllMocks());

function semSairDaMata(semente: number, trilha: { x: number; z: number }[]): void {
  const mapa = new Mapa(semente);
  for (const { x, z } of trilha) {
    const naMina = z > mapa.trilho.em(0, 1).posicao.z - 4 && z < mapa.saida.z + 4;
    if (!naMina) expect(Math.abs(mapa.desvio(x, z))).toBeLessThan(MATA);
    expect(z).toBeGreaterThan(-7);
    expect(z).toBeLessThan(mapa.gigante.z + 17);
  }
}

describe('floresta jogada', () => {
  it.each([11, 12, 13, 14])('dura de 45 a 110 s na semente %i, com estrelas e pontos', async semente => {
    const { fim, segundos, placar, trilha } = await correr('floresta', semente);
    expect(fim).toBe('concluir');
    expect(segundos).toBeGreaterThan(45);
    expect(segundos).toBeLessThan(110);
    expect(placar.estrelas).toBeGreaterThanOrEqual(3);
    expect(placar.pontos).toBeGreaterThan(2000);
    semSairDaMata(semente, trilha);
  });

  it.each([1, 2, 3])('quem só corre para a frente perde vida e a fase acaba, na semente %i', async semente => {
    const { fim, placar, trilha } = await correr('floresta', semente, () => ({ y: 1 }));
    expect(fim).toBe('falhar');
    expect(placar.vida).toBe(0);
    semSairDaMata(semente, trilha);
  });

  it('quem capota uma vez volta ao trilho e termina a fase', async () => {
    let solto = 0;
    const { fim, trilha } = await correr('floresta', 1, (_, { fase, personagem }) => {
      const { z, y } = personagem.raiz.position;
      // Uns segundos sem segurar o corpo na primeira curva da mina.
      if (z > BOCA && y < -2 && solto < 150) return void solto++, {};
      return fase.piloto();
    });
    expect(fim).toBe('concluir');
    expect(trilha.some((p, i) => i > 0 && p.z < trilha[i - 1]!.z - 8)).toBe(true);
    semTravar(trilha);
  });

  it.each(['chuta', 'para na frente dele'] as const)('no encontro com o caçador, quem %s', async como => {
    const derrubados = vi.spyOn(PAINEL_NULO, 'bonus');
    let [parado, antes, menor] = [0, 1, 1];
    await correr('floresta', 2, (_, { fase, personagem, placar }) => {
      const { z } = personagem.raiz.position;
      if (z < CACADOR.gatilho) antes = placar.vida;
      else if (z < BOCA) menor = Math.min(menor, placar.vida);
      if (z > CACADOR.z + 4 && z < BOCA) derrubados.mockName('passou');
      if (como === 'chuta' || z < CACADOR.z - 6 || z > CACADOR.z + 4) return fase.piloto();
      return parado++ < 60 * 3 ? {} : { ...fase.piloto(), pular: false };
    });
    const chutou = derrubados.mock.calls.some(([texto]) => texto?.startsWith('KICK'));
    expect(derrubados.getMockName()).toBe('passou');
    expect(chutou).toBe(como === 'chuta');
    // Sem o chute leva tiro, mas passa.
    expect(antes - menor > 0.1).toBe(!chutou);
  });

  it('quem volta para trás para no começo de cada mata', async () => {
    const primeira = await correr('floresta', 1, passo => ({ y: passo < 60 * 20 ? -1 : 0 }));
    semSairDaMata(1, primeira.trilha);
    expect(Math.min(...primeira.trilha.map(p => p.z))).toBeLessThan(-5);

    const { saida } = new Mapa(1);
    let pousou = 0;
    const { trilha } = await correr('floresta', 1, (_, { fase, personagem }) => {
      if (personagem.raiz.position.z > saida.z + LONGE.queda + 1) pousou ||= 1;
      return pousou && pousou++ < 60 * 20 ? { y: -1 } : fase.piloto();
    });
    const depois = trilha.slice(trilha.findIndex(p => p.z > saida.z + LONGE.queda));
    expect(Math.min(...depois.map(p => p.z))).toBeGreaterThan(saida.z + 3);
    expect(Math.min(...depois.map(p => p.z))).toBeLessThan(saida.z + 6);
  });

  it('o painel recebe as coordenadas e os contatos do que está perto', async () => {
    const linhas = vi.spyOn(PAINEL_NULO, 'linhas');
    const localizar = vi.spyOn(PAINEL_NULO, 'localizar');
    let [comUrso, comTrilhos] = [0, 0];
    await correr('floresta', 1, (_, { fase }) => {
      const radar = localizar.mock.calls[0]![2] as RadarDaMata;
      if (radar.contatos.some(c => c.tipo === 'pessoa')) comUrso++;
      if (radar.trilhos.some(t => t.length > 5)) comTrilhos++;
      return fase.piloto();
    });
    expect(comUrso).toBeGreaterThan(60);
    expect(comTrilhos).toBeGreaterThan(60);
    const ys = linhas.mock.calls.map(([l]) => l[1]![0]);
    expect(linhas.mock.calls[0]![0].map(l => l[1])).toEqual(['X-COORD', 'Y-COORD', 'Z-COORD']);
    expect(new Set(ys).size).toBeGreaterThan(300);
  });

  it('o urso já está no lugar dele antes do primeiro passo, com a tela de abertura por cima', async () => {
    const passo = vi.spyOn(Cenario.prototype, 'passo');
    let antesDoPrimeiro = -1;
    await correr('floresta', 1, (n, { fase }) => {
      if (n === 0) antesDoPrimeiro = passo.mock.calls.length;
      return fase.piloto();
    });
    // Duas vezes: o desenho mistura a posição de antes com a de agora.
    expect(antesDoPrimeiro).toBe(2);
  });
});
