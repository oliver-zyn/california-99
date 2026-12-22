import { describe, expect, it } from 'vitest';
import { Corredor, PARADO } from '../src/fases/calcada/corredor';
import { Mundo } from '../src/fases/calcada/mundo';
import { BARRIL, CANCELA, CHEGADA, type IdSala, PORTAS, SALAS, salaEm, sortearMapa, Trilho } from '../src/fases/estudio/mapa';
import { abertura, type AvisosDoCenario, Mecanismos } from '../src/fases/estudio/mecanismos';
import { PASSO } from '../src/motor/laco';
import { correr, semTravar, vigiarTremida } from './robo';

const mudo: AvisosDoCenario = { laser() {}, barril() {}, grade() {} };

function montar(avisos: Partial<AvisosDoCenario> = {}) {
  const mapa = sortearMapa(1);
  const mundo = new Mundo();
  mundo.por(...mapa.solidos);
  const mecanismos = new Mecanismos(mapa, mundo, { ...mudo, ...avisos });
  return { mapa, mundo, mecanismos, jogador: new Corredor(mundo) };
}

/** Uma vez por segundo. */
const pulaSemOlhar = (passo: number) => passo % 60 < 12;

describe('invasão do estúdio', () => {
  it.each([11, 12, 13])('dura de 60 a 120 s na semente %i e passa pelos quatro cenários', async semente => {
    const { fim, segundos, placar, trilha } = await correr('estudio', semente);
    expect(fim).toBe('concluir');
    expect(segundos).toBeGreaterThan(60);
    expect(segundos).toBeLessThan(120);
    expect(placar.pontos).toBeGreaterThan(1000);
    semTravar(trilha);
    let sala: IdSala = 'patio';
    const visitadas: IdSala[] = [sala];
    for (const { x, z, y } of trilha) {
      const nova = salaEm(x, z, sala);
      if (nova !== sala) visitadas.push((sala = nova));
      expect(x > SALAS[sala].x0 - 0.7 && x < SALAS[sala].x1 + 0.7 && z > SALAS[sala].z0 - 0.7 && z < SALAS[sala].z1 + 0.7).toBe(true);
      expect(y).toBeGreaterThan(-0.3);
    }
    expect(visitadas).toEqual(['patio', 'espaco', 'cozinha', 'castelo', 'atelie']);
    const { x, z } = trilha.at(-1)!;
    expect(Math.hypot(x - CHEGADA.x, z - CHEGADA.z)).toBeLessThan(CHEGADA.raio);
  });

  it('sem pular ninguém passa da cancela', async () => {
    const { fim, trilha } = await correr('estudio', 2, () => ({ y: 1 }));
    expect(Math.max(...trilha.map(p => p.z))).toBeLessThan(CANCELA);
    expect(fim).not.toBe('concluir');
  });

  it.each([1, 2, 3])('quem se deixa pegar perde vida e recomeça antes, na semente %i', async semente => {
    const { placar, trilha } = await correr('estudio', semente, passo => ({ y: 1, pular: pulaSemOlhar(passo) }));
    expect(placar.vida).toBeLessThan(1);
    const recuou = trilha.some((p, i) => i > 0 && trilha[i - 1]!.z - p.z > 5);
    expect(recuou).toBe(true);
  });

  it('ninguém treme quando a corrida para: nem no quadro final, nem ao ser posto para fora', async () => {
    const final = vigiarTremida();
    await correr('estudio', 1, (_, partida) => (final.olhar(partida), partida.fase.piloto()));
    expect(final.tremidas).toBe(0);
    const fora = vigiarTremida();
    const { placar } = await correr('estudio', 1, (passo, partida) => (fora.olhar(partida), { y: 1, pular: pulaSemOlhar(passo) }));
    expect(placar.vida).toBeLessThan(1);
    expect(fora.tremidas).toBe(0);
  });
});

describe('mapa do estúdio', () => {
  it('o trilho começa no portão, cruza cada porta pelo vão e acaba no quadro', () => {
    const trilho = new Trilho();
    let portas = 0;
    let sala: IdSala = 'patio';
    for (let s = 6; s < trilho.fim; s += 0.1) {
      const [x, z] = trilho.ponto(s);
      const nova = salaEm(x, z, sala);
      if (nova === sala) continue;
      const porta = PORTAS.find(p => p.de === sala && p.para === nova);
      expect(porta).toBeDefined();
      expect(Math.abs(porta!.eixo === 'x' ? z - porta!.z : x - porta!.x)).toBeLessThan(porta!.vao / 2);
      [sala, portas] = [nova, portas + 1];
    }
    expect(portas).toBe(PORTAS.length);
  });

  it.each([1, 2, 3, 4, 5, 6])('na semente %i nenhuma peça parada fecha o trilho', semente => {
    const { solidos, estrelas } = sortearMapa(semente);
    const trilho = new Trilho();
    expect(estrelas).toHaveLength(6);
    const noTrilho = solidos.filter(o => {
      for (let s = 12; s < trilho.fim; s += 0.5) {
        const [x, z] = trilho.ponto(s);
        if ((o.base ?? 0) < 1.7 && o.topo > 1.5 && Math.abs(x - o.x) < o.hx + 0.3 && Math.abs(z - o.z) < o.hz + 0.3) return true;
      }
      return false;
    });
    expect(noTrilho).toEqual([]);
  });
});

describe('mecanismos', () => {
  it('o raio pega quem corre no chão e poupa quem pula', () => {
    for (const [y, vezes] of [[0, 1], [0.9, 0]] as const) {
      let acertos = 0;
      const { mecanismos, jogador } = montar({ laser: () => acertos++ });
      const raio = mecanismos.lasers[0]!;
      jogador.por(raio.x, y, 170, 0);
      for (let t = 0; t < raio.periodo && !acertos; t += PASSO) mecanismos.passo(t, jogador);
      expect(acertos).toBe(vezes);
    }
  });

  it('a grade fica aberta mais da metade do tempo, cai de uma vez e nunca esmaga', () => {
    const { mecanismos, jogador } = montar();
    const grade = mecanismos.grades[0]!;
    const ciclo = Array.from({ length: 200 }, (_, i) => abertura((i / 200) * grade.periodo, grade.periodo));
    expect(ciclo.filter(a => a === 1).length).toBeGreaterThan(100);
    expect(Math.min(...ciclo)).toBe(0);

    jogador.por(grade.x, 0, grade.z, 0);
    for (let t = 0; t < grade.periodo; t += PASSO) {
      mecanismos.passo(t, jogador);
      expect(grade.solido.base).toBeGreaterThan(2);
    }
  });

  it('o barril derruba uma vez por volta', () => {
    let quedas = 0;
    const { mecanismos, jogador } = montar({ barril: () => quedas++ });
    const barril = mecanismos.barris[0]!;
    jogador.por(0, 0, barril.z, 0);
    for (let t = 0; t < BARRIL.periodo; t += PASSO) mecanismos.passo(t, jogador);
    expect(quedas).toBe(1);
  });

  it('quem anda contra um painel que passa é empurrado, sem ficar preso dentro', () => {
    const { mecanismos, jogador } = montar();
    const painel = mecanismos.vaivens[0]!;
    jogador.por(painel.de[0] + 2, 0, painel.de[1] - 1, 0);
    for (let t = 0; t < painel.periodo * 2; t += PASSO) {
      mecanismos.passo(t, jogador);
      jogador.passo(PASSO, { ...PARADO, y: jogador.posicao.z < painel.de[1] + 1 ? 1 : 0 }, 0);
      const dentro = Math.abs(jogador.posicao.x - painel.x) < painel.hx && Math.abs(jogador.posicao.z - painel.z) < painel.hz;
      expect(dentro).toBe(false);
    }
  });
});
