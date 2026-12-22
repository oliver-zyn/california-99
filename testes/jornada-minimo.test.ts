import { expect, it } from 'vitest';
import { FASES } from '../src/motor/fases';
import { Placar, TEMPO_INICIAL } from '../src/motor/placar';
import { correr } from './robo';

// Quem chega no pior caso, sem tempo e quase sem vida, e joga mais devagar que o robô, ainda termina a fase.
it.each(FASES.filter(f => !f.oculta).map(f => f.id))('entrar na fase %s com o mínimo dá e sobra', async id => {
  const placar = new Placar();
  placar.ferir(0.99);
  placar.passo(TEMPO_INICIAL - 1);
  placar.passarDeFase();
  const { fim, segundos } = await correr(id, 2, undefined, { placar });
  expect(fim).toBe('concluir');
  // Folga de metade do que o robô levou, para quem é mais lento.
  expect(placar.tempo).toBeGreaterThan(segundos / 2);
});
