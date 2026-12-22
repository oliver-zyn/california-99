import { describe, expect, it } from 'vitest';
import { Placar } from '../src/motor/placar';
import { dentroDoCorredor, semGrudar } from './libelula-apoio';
import { correr, vigiarTremida } from './robo';

describe('voo da libélula', () => {
  it('termina entre 60 e 120 s, com estrelas, sem perder vida', async () => {
    const placar = new Placar();
    const r = await correr('libelula', 11, undefined, { placar });
    expect(r.fim).toBe('concluir');
    expect(r.segundos).toBeGreaterThan(60);
    expect(r.segundos).toBeLessThan(120);
    expect(placar.estrelas).toBeGreaterThanOrEqual(3);
    expect(placar.vida).toBeGreaterThan(0.85);
  });

  it('sem mãos no controle, bate, perde vida e não fica preso', async () => {
    const placar = new Placar();
    const r = await correr('libelula', 2, () => ({}), { placar });
    expect(r.fim).not.toBe('tempo');
    expect(placar.vida).toBeLessThan(1);
    semGrudar(r.trilha);
    dentroDoCorredor(2, r.trilha);
  });

  it('o vão estreito só deixa passar de lado', async () => {
    const [deLado, deitado] = [new Placar(), new Placar()];
    await correr('libelula', 7, undefined, { placar: deLado });
    await correr('libelula', 7, (_, { fase }) => ({ ...fase.piloto(), pular: false }), { placar: deitado });
    expect(deitado.vida).toBeLessThan(deLado.vida);
    expect(deLado.pontos - deitado.pontos).toBeGreaterThanOrEqual(300);
  });

  it('nada treme entre dois passos num monitor rápido', async () => {
    const vigias = [vigiarTremida()];
    await correr('libelula', 4, (passo, partida) => {
      // Abertura, cidade com helicóptero, céu com esquadrilha, nave-mãe e máquina.
      if (passo % 1000 === 0) vigias.push(vigiarTremida());
      if (passo % 1000 < 260) vigias.at(-1)!.olhar(partida);
      return partida.fase.piloto();
    }, { quieto: false });
    expect(vigias.map(v => v.tremidas).filter(Boolean)).toEqual([]);
  });
});
