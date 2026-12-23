import { afterEach, describe, expect, it, vi } from 'vitest';
import { CENAS } from '../src/fases/libelula/cenas';
import { Voo } from '../src/fases/libelula/voo';
import { espiarVoo } from './libelula-apoio';
import { correr } from './robo';

afterEach(() => vi.restoreAllMocks());

const CANTOS = [[1, 1], [-1, -1], [-1, 1], [1, -1]] as const;

describe('alcance nas cenas da libélula', () => {
  it.each([4, 7])('semente %i: quem chega com a alavanca num canto não bate em nada enquanto o voo segue sozinho', async semente => {
    const voo = espiarVoo();
    const batidas = new Set<string>();
    let rumo = '';
    const bater = Voo.prototype.bater;
    vi.spyOn(Voo.prototype, 'bater').mockImplementation(function (this: Voo, ...a) {
      const { s, u, v } = this;
      const forca = bater.apply(this, a);
      const cena = CENAS.findIndex(c => s > c.s0 && s < c.s1);
      if (cena >= 0) batidas.add(`cena ${cena} rumo ${rumo} perto de s ${Math.round(s / 20) * 20} u ${Math.round(u / 5) * 5} v ${Math.round(v / 5) * 5}`);
      return forca;
    });
    // Cada corrida leva um lado diferente a cada cena: em quatro, todas viram todos.
    for (let j = 0; j < CANTOS.length; j++) {
      const { fim } = await correr('libelula', semente, (passo, { fase }) => {
        const s = passo ? voo().s : 0;
        const i = CENAS.findIndex(c => s > c.s0 - 60 && s < c.s1);
        if (i < 0) return fase.piloto();
        const [x, y] = CANTOS[(i + j) % CANTOS.length]!;
        rumo = `${x},${y}`;
        return { x, y };
      });
      expect(fim).toBe('concluir');
    }
    expect([...batidas]).toEqual([]);
  });
});
