import { describe, expect, it } from 'vitest';
import { corredorEm, sortearPercurso } from '../src/fases/neve/percurso';
import { Relevo } from '../src/fases/neve/relevo';
import type { Comandos } from '../src/motor/entrada';
import { Sorteio } from '../src/motor/sorteio';
import { correr, dentroDoMapa } from './robo';

describe('neve ao acaso', () => {
  it.each([5, 6, 7, 8])('aguenta comandos sorteados na semente %i', async semente => {
    const s = new Sorteio(semente);
    let c: Partial<Comandos> = {};
    const { fim, trilha } = await correr('neve', semente, passo => {
      if (passo % 25 === 0) {
        c = { x: s.escolher([-1, 0, 1]), y: s.escolher([-1, 0, 0, 1]), pular: s.chance(0.4), acao: s.chance(0.3), especial: s.chance(0.3) };
      }
      return c;
    });
    expect(fim).not.toBe('tempo');
    dentroDoMapa(semente, trilha);
  });

  it('sempre deixa um corredor livre', () => {
    for (let semente = 1; semente <= 24; semente++) {
      const relevo = new Relevo(semente);
      for (const o of sortearPercurso(relevo, semente).obstaculos) {
        const meio = corredorEm(o.z, semente, relevo.larguraEm(o.z));
        const folga = Math.abs(relevo.uEm(o.x, o.z) - meio) - o.raio;
        expect(folga, `semente ${semente}, z ${o.z.toFixed(0)}`).toBeGreaterThan(2.5);
      }
    }
  });
});
