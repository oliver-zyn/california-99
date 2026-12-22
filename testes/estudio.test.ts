import { AmbientLight, DirectionalLight, Scene } from 'three';
import { describe, expect, it } from 'vitest';
import { Corredor, PARADO } from '../src/fases/calcada/corredor';
import { Gentes } from '../src/fases/calcada/gente';
import { Mundo } from '../src/fases/calcada/mundo';
import { Equipe } from '../src/fases/estudio/equipe';
import { BARRIL, CANCELA, CHEGADA, type IdSala, PORTAS, SALAS, salaEm, sortearMapa, Trilho } from '../src/fases/estudio/mapa';
import { abertura, type AvisosDoCenario, Mecanismos } from '../src/fases/estudio/mecanismos';
import { PASSO } from '../src/motor/laco';
import type { Radar } from '../src/motor/painel/instrumentos';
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

  it.each([42, 100])('depois de posto para fora em z = %i dá para ficar parado e recomeçar', async ate => {
    let voltou = Infinity;
    let antes = 0;
    const { fim, placar, avisos } = await correr('estudio', 1, (passo, { fase, personagem }) => {
      const { z } = personagem.raiz.position;
      if (antes - z > 5) voltou = Math.min(voltou, passo);
      antes = z;
      if (voltou === Infinity) return z < ate ? fase.piloto() : {};
      return passo < voltou + 60 * 12 ? {} : fase.piloto();
    });
    expect(avisos.filter(a => a === 'OUT!')).toHaveLength(1);
    expect(placar.vida).toBeGreaterThan(0.7);
    expect(fim).toBe('concluir');
  });

  it('cada cenário tem a sua luz, e a bússola gira para o lado da curva', async () => {
    const luzes = new Map<IdSala, string>();
    const rumos = new Map<IdSala, number>();
    let sala: IdSala = 'patio';
    let vistos = 0;
    await correr('estudio', 1, (_, { fase, cena, personagem, instrumento }) => {
      const { x, z } = personagem.raiz.position;
      sala = salaEm(x, z, sala);
      const s = SALAS[sala];
      // Longe das portas, onde a luz já trocou e a câmera já virou.
      if (Math.abs(x - (s.x0 + s.x1) / 2) < 6 && Math.abs(z - (s.z0 + s.z1) / 2) < 12) {
        const cores: string[] = [];
        cena.traverseVisible(o => {
          if (o instanceof AmbientLight || (o instanceof DirectionalLight && o.castShadow)) cores.push(o.color.getHexString());
        });
        luzes.set(sala, cores.join());
        const radar = instrumento as Radar;
        rumos.set(sala, radar.rumo);
        vistos = Math.max(vistos, radar.contatos.length);
      }
      return fase.piloto();
    });
    expect(new Set(luzes.values()).size).toBe(5);
    expect(vistos).toBeGreaterThan(0);
    // O pátio sobe a tela; o espaço fica à direita dele; o castelo volta para a esquerda.
    expect(Math.abs(rumos.get('patio')!)).toBeLessThan(20);
    expect(rumos.get('espaco')).toBeGreaterThan(45);
    expect(rumos.get('castelo')).toBeLessThan(-45);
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

describe('equipe', () => {
  it('larga o jogador quando a corrida acaba com alguém segurando', () => {
    const { mundo, mapa, jogador } = montar();
    const nada = () => undefined;
    const equipe = new Equipe(mundo, new Trilho(), { esbarrou: nada, agarrou: nada, soltou: nada, expulsou: nada, derrubou: nada, saltou: nada });
    equipe.povoar(new Scene(), new Gentes(), mapa.gente, 1);
    const guarda = equipe.pessoas.find(p => p.persegue)!;
    jogador.por(guarda.posicao.x, 0, guarda.posicao.z - 0.7, 0);
    equipe.passo(PASSO, jogador, 'patio', jogador.posicao.z + 10, false);
    expect(jogador.estado).toBe('preso');
    equipe.largar(jogador);
    expect(jogador.estado).toBe('livre');
    expect(guarda.estado).toBe('normal');
  });
});

describe('volta do estúdio', () => {
  it('em qualquer ponto de volta, quem persegue recomeça logo atrás ou onde vigiava', () => {
    const { mundo, mapa } = montar();
    const nada = () => undefined;
    const trilho = new Trilho();
    const equipe = new Equipe(mundo, trilho, { esbarrou: nada, agarrou: nada, soltou: nada, expulsou: nada, derrubou: nada, saltou: nada });
    equipe.povoar(new Scene(), new Gentes(), mapa.gente, 1);
    const quem = equipe.pessoas.filter(p => p.alguem.papel === 'perseguidor');
    for (let s = 16; s < trilho.fim; s += 4) {
      equipe.recuar(s);
      const [x, z] = trilho.ponto(s - 11);
      for (const p of quem) {
        const longe = Math.hypot(p.posicao.x - x, p.posicao.z - z);
        if (s < 56) expect([p.posicao.x, p.posicao.z]).toEqual([p.alguem.x, p.alguem.z]);
        else if (s > 60) expect(longe, `s = ${s}`).toBeLessThan(1.5);
      }
    }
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
