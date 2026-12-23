import { Vector3 } from 'three';
import { afterEach, expect, it, vi } from 'vitest';
import { filmar, type Filmagem } from './apoio-camera';
import { espiarVoo } from './libelula-apoio';

afterEach(() => vi.restoreAllMocks());

/** Depois de `volta()`, com a alavanca presa à direita, conta os quadros em que ela vai para cada lado da tela. */
async function lados(voo: ReturnType<typeof espiarVoo>, semente: number, volta: () => boolean, filmagem: Filmagem) {
  const direita = new Vector3();
  let [quadros, certo, errado] = [0, 0, 0];
  await filmar('libelula', semente, ({ camera }) => {
    if (!volta() || quadros++ < 20 || quadros > 60) return;
    direita.setFromMatrixColumn(camera.three.matrixWorld, 0);
    const vai = voo().vu * direita.x;
    if (Math.abs(vai) > 0.5) vai > 0 ? certo++ : errado++;
  }, filmagem);
  return { certo: certo > 20, errado };
}

it('depois da cena da nave, direita é direita da tela para quem entrou nela segurando E', async () => {
  const voo = espiarVoo();
  expect(await lados(voo, 3, () => voo()?.s > 2060, {
    segundos: 75,
    comandos: ({ cinema }, fase) => {
      const s = voo()?.s ?? 0;
      if (s < 1900 || s > 2300) return fase.piloto();
      if (cinema.ativa) return { x: cinema.tempo > 1 ? 1 : 0 };
      return s < 1995 ? { ...fase.piloto(), acao: true } : { x: 1 };
    },
  })).toEqual({ certo: true, errado: 0 });
}, 60_000);

it('depois do rodopio, direita é direita da tela para quem bateu segurando E', async () => {
  const voo = espiarVoo();
  let [n, bateu] = [0, 0];
  expect(await lados(voo, 3, () => bateu > 0 && n > bateu + 80, {
    segundos: 45,
    mexer: ({ placar }) => { placar.vida = 1; },
    comandos: ({ cinema }) => {
      n++;
      if (cinema.ativa) return {};
      if (!bateu && voo()?.vs < -5) bateu = n;
      if (!bateu) return { acao: true, y: -1 };
      return n < bateu + 10 ? { acao: true } : { x: 1 };
    },
  })).toEqual({ certo: true, errado: 0 });
}, 60_000);
