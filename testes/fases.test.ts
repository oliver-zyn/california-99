import { describe, expect, it } from 'vitest';
import { FASES } from '../src/motor/fases';
import { correr, semTravar } from './robo';

describe.each(FASES.map(f => f.id))('robô na fase %s', id => {
  it.each([1, 2, 3, 4, 5, 6])('chega ao fim na semente %i sem ficar preso', async semente => {
    const { fim, trilha } = await correr(id, semente);
    expect(fim).toBe('concluir');
    semTravar(trilha);
  });
});
