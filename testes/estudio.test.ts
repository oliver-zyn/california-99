import { AmbientLight, DirectionalLight } from 'three';
import { describe, expect, it } from 'vitest';
import { CANCELA, CHEGADA, type IdSala, PORTAS, SALAS, salaEm } from '../src/fases/estudio/mapa';
import type { Radar } from '../src/motor/painel/instrumentos';
import { correr, semTravar, vigiarTremida } from './robo';

/** Uma vez por segundo. */
const pulaSemOlhar = (passo: number) => passo % 60 < 12;

describe('invasão do estúdio', () => {
  it.each([11, 12, 13, 14, 15])('dura de 40 a 75 s na semente %i e passa pelos quatro cenários', async semente => {
    const { fim, segundos, placar, trilha } = await correr('estudio', semente);
    expect(fim).toBe('concluir');
    expect(segundos).toBeGreaterThan(40);
    expect(segundos).toBeLessThan(75);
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
      // Longe das portas, onde a luz já trocou e a câmera já virou.
      if (PORTAS.every(o => Math.hypot(x - o.x, z - o.z) > 9.5)) {
        const cores: string[] = [];
        cena.traverseVisible(o => {
          if (o instanceof AmbientLight || (o instanceof DirectionalLight && o.castShadow)) cores.push(o.color.getHexString());
        });
        luzes.set(sala, cores.join());
        const radar = instrumento as Radar;
        if (Math.abs(radar.rumo) > Math.abs(rumos.get(sala) ?? 0)) rumos.set(sala, radar.rumo);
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
