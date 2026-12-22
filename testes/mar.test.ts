import { describe, expect, it } from 'vitest';
import { MeshPhongMaterial, Vector3 } from 'three';
import { molhar, molharVivo } from '../src/fases/mar/agua';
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
    // A posição é a dos pés, que giram a 1 m do quadril.
    expect(p.y).toBeGreaterThan(fundo.altura(p.x, p.z) - 1.3);
  }
}

describe('mar', () => {
  it.each([11, 12, 13])('dura de 60 a 120 s na semente %i, com estrelas e pontos', async semente => {
    const { fim, segundos, placar, trilha } = await correr('mar', semente);
    expect(fim).toBe('concluir');
    expect(segundos).toBeGreaterThan(60);
    expect(segundos).toBeLessThan(120);
    expect(placar.estrelas).toBeGreaterThanOrEqual(3);
    expect(placar.vida).toBeGreaterThan(0.3);
    semTravar(trilha);
    dentroDoMar(semente, trilha);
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

  it('o caminho do fundo é livre em todas as sementes', () => {
    for (let semente = 1; semente <= 30; semente++) {
      const fundo = new Fundo(semente);
      for (let z = -8; z < FIM - 10; z += 1) {
        const x = fundo.caminho(z);
        const livre = [2.5, 3.5, 4.5, 6].some(alto => fundo.livre(x, fundo.altura(x, z) + alto, z, 0.9));
        expect(livre, `semente ${semente}, z ${z}`).toBe(true);
      }
    }
  });

  it('nada fica dentro da pedra, do chão nem da parede depois do empurrão', () => {
    const fundo = new Fundo(3);
    const s = new Sorteio(4);
    const p = new Vector3();
    for (let i = 0; i < 3000; i++) {
      p.set(s.entre(-40, 40), s.entre(-30, -2), s.entre(COMECO, FIM));
      for (let k = 0; k < 12 && fundo.empurrar(p, 0.5); k++);
      expect(p.y).toBeGreaterThan(fundo.altura(p.x, p.z) + 0.4);
    }
  });
});

describe('materiais do mar', () => {
  it('ajustes diferentes não dividem o mesmo programa', () => {
    const chave = (m: MeshPhongMaterial): string => m.customProgramCacheKey();
    const chaves = [
      molhar(new MeshPhongMaterial()),
      molharVivo(new MeshPhongMaterial(), 1, 0.5),
      molharVivo(new MeshPhongMaterial(), 0.2, 2.4),
      molharVivo(new MeshPhongMaterial(), 1.5, 2),
    ].map(chave);
    expect(new Set(chaves).size).toBe(4);
    expect(chave(molharVivo(new MeshPhongMaterial(), 1, 0.5))).toBe(chaves[1]);
  });
});
