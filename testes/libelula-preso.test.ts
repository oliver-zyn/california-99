import { describe, expect, it } from 'vitest';
import { dentroDoCorredor, semGrudar } from './libelula-apoio';
import { correr } from './robo';

describe('direção presa', () => {
  // Sementes e lados em que a libélula já ficou grudada num prédio, com a câmera do clipe em cena.
  it.each([[1, -1, 0], [2, -1, 0], [3, -1, 0], [4, 1, 650], [1, -1, 1600], [2, 1, 1600]])('semente %i, lado %i desde o passo %i: não gruda', async (semente, x, desde) => {
    const r = await correr('libelula', semente, (passo, { fase }) => (passo > desde && passo < desde + 1200 ? { x } : fase.piloto()));
    expect(r.fim).not.toBe('tempo');
    semGrudar(r.trilha);
    dentroDoCorredor(semente, r.trilha);
  });
});
