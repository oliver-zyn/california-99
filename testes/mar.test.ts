import { describe, expect, it } from 'vitest';
import { COMECO, FIM, Fundo } from '../src/fases/mar/fundo';
import type { Comandos } from '../src/motor/entrada';
import { Sorteio } from '../src/motor/sorteio';
import { correr, type Corrida, semTravar } from './robo';

/** Debaixo d'água, sempre dentro da passagem e acima do chão; na onda, sempre em cima dela. */
function dentroDoMar(semente: number, trilha: Corrida['trilha']): void {
  const fundo = new Fundo(semente);
  for (const p of trilha) {
    expect(p.y).toBeLessThan(26);
    if (p.z > FIM + 6) continue;
    expect(p.z).toBeGreaterThan(COMECO - 2);
    expect(Math.abs(p.x - fundo.centro(p.z))).toBeLessThan(fundo.meiaLargura(p.z) + 9);
    // A posição é a dos pés, que giram a 1 m do quadril: na beira de um degrau, vale o chão mais baixo ao lado.
    const chao = Math.min(...[[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].map(([x, z]) => fundo.altura(p.x + x!, p.z + z!)));
    expect(p.y).toBeGreaterThan(chao - 1.3);
  }
}

describe('mar', () => {
  it.each([11, 12, 13])('dura de 45 a 110 s na semente %i, com estrelas e pontos', async semente => {
    const { fim, segundos, placar, trilha } = await correr('mar', semente);
    expect(fim).toBe('concluir');
    expect(segundos).toBeGreaterThan(45);
    expect(segundos).toBeLessThan(110);
    expect(placar.estrelas).toBeGreaterThanOrEqual(3);
    expect(placar.vida).toBeGreaterThan(0.3);
    semTravar(trilha);
    dentroDoMar(semente, trilha);
  });

  it.each([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])('quem não aperta nada não chega ao fim, na semente %i', async semente => {
    const { fim } = await correr('mar', semente, () => ({}));
    expect(fim).toBe('falhar');
  });

  it.each([5, 6, 7, 8])('aguenta comandos sorteados na semente %i', async semente => {
    const s = new Sorteio(semente);
    let c: Partial<Comandos> = {};
    const { fim, trilha } = await correr('mar', semente, passo => {
      if (passo % 25 === 0) c = { x: s.escolher([-1, 0, 1]), y: s.escolher([-1, 0, 0, 1]), pular: s.chance(0.4), acao: s.chance(0.3), especial: s.chance(0.3) };
      return c;
    });
    expect(['concluir', 'falhar']).toContain(fim);
    dentroDoMar(semente, trilha);
  });
});
