import { describe, expect, it } from 'vitest';
import { correr, dentroDoMapa, semTravar } from './robo';

describe('descida da neve', () => {
  it.each([11, 12, 13])('dura de 60 a 120 s na semente %i, com pontos e quase sem dano', async semente => {
    const { fim, segundos, placar, trilha } = await correr('neve', semente);
    expect(fim).toBe('concluir');
    expect(segundos).toBeGreaterThan(60);
    expect(segundos).toBeLessThan(120);
    expect(placar.pontos).toBeGreaterThan(1000);
    expect(placar.vida).toBeGreaterThan(0.7);
    expect(placar.estrelas).toBeGreaterThan(0);
    dentroDoMapa(semente, trilha);
  });

  it.each([1, 2, 3, 4])('aguenta quem segue reto e bate em tudo, na semente %i', async semente => {
    const { fim, placar, trilha } = await correr('neve', semente, () => ({ y: 1 }));
    expect(fim).not.toBe('tempo');
    expect(placar.vida).toBeLessThan(1);
    if (fim === 'falhar') expect(placar.vida).toBe(0);
    semTravar(trilha);
    dentroDoMapa(semente, trilha);
  });
});
