import { describe, expect, it } from 'vitest';
import { FASES } from '../src/motor/fases';
import { DESCANSO, Placar, TEMPO_MINIMO } from '../src/motor/placar';
import { correr } from './robo';

const jogo = FASES.filter(f => !f.oculta);

describe('jogo inteiro', () => {
  it('o robô joga as fases em sequência com um placar só, sem perder por tempo nem por vida', async () => {
    const placar = new Placar();
    let pontos = 0;
    for (const { id } of jogo) {
      expect(placar.tempo).toBeGreaterThanOrEqual(TEMPO_MINIMO);
      expect(placar.vida).toBeGreaterThanOrEqual(DESCANSO);
      const { fim } = await correr(id, 1, undefined, { placar });
      expect(fim, id).toBe('concluir');
      expect(placar.pontos).toBeGreaterThan(pontos);
      pontos = placar.pontos;
      placar.passarDeFase();
    }
  });
});
