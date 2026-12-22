import { describe, expect, it } from 'vitest';
import { Sorteio } from '../src/motor/sorteio';
import { dentroDoCorredor, semGrudar } from './libelula-apoio';
import { correr } from './robo';

describe('voo da libélula com comandos ao acaso', () => {
  it.each([3, 4, 5, 6])('comandos ao acaso (semente %i) não saem do corredor nem travam', async semente => {
    const s = new Sorteio(semente);
    let c = {};
    const r = await correr('libelula', semente, passo => {
      if (passo % 25 === 0) c = { x: s.entre(-1.4, 1.4), y: s.entre(-1.4, 1.4), pular: s.chance(0.3), especial: s.chance(0.4), acao: s.chance(0.2) };
      return c;
    });
    expect(r.fim).not.toBe('tempo');
    semGrudar(r.trilha);
    dentroDoCorredor(semente, r.trilha);
  });
});
