import { afterEach, describe, expect, it, vi } from 'vitest';
import { CENAS } from '../src/fases/libelula/cenas';
import { sortearPercurso } from '../src/fases/libelula/percurso';
import { Trajeto } from '../src/fases/libelula/trajeto';
import { Voo } from '../src/fases/libelula/voo';
import { PAINEL_NULO } from '../src/motor/painel/painel';
import { espiarVoo } from './libelula-apoio';
import { correr } from './robo';

afterEach(() => vi.restoreAllMocks());

const CANTOS = [[1, 1], [-1, -1], [-1, 1], [1, -1]] as const;

describe('alcance nas cenas da libélula', () => {
  // Quem não vê a frente pode segurar a alavanca para qualquer lado, do começo ao fim da cena.
  it.each([4, 7])('semente %i: com a alavanca num canto, ninguém bate no que a câmera não mostra, e na volta o aviso diz para onde ir', async semente => {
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
    const { passagens } = sortearPercurso(new Trajeto(semente), semente);
    const avisos = new Set<string>();
    vi.spyOn(PAINEL_NULO, 'aviso').mockImplementation(texto => {
      const { s, u, v } = voo();
      const proxima = passagens.find(p => p.s > s + 24);
      if (!proxima || !['LEFT!', 'RIGHT!', 'CLIMB!', 'DIVE!'].includes(texto)) return;
      avisos.add(texto);
      const falta = { 'LEFT!': proxima.u - u, 'RIGHT!': u - proxima.u, 'CLIMB!': proxima.v - v, 'DIVE!': v - proxima.v }[texto]!;
      expect(falta, `${texto} em s ${s}`).toBeGreaterThan(2.9);
    });
    // Cada corrida leva um lado diferente a cada cena: em quatro, todas viram todos.
    for (let j = 0; j < CANTOS.length; j++) {
      const { fim } = await correr('libelula', semente, (passo, { fase }) => {
        const s = passo ? voo().s : 0;
        const i = CENAS.findIndex(c => s > c.s0 - 10 && s < c.s1);
        if (i < 0) return fase.piloto();
        const [x, y] = CANTOS[(i + j) % CANTOS.length]!;
        rumo = `${x},${y}`;
        return { x, y };
      });
      expect(fim).toBe('concluir');
    }
    expect([...batidas]).toEqual([]);
    expect(avisos.size).toBeGreaterThan(1);
  });
});
