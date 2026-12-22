import { afterAll, describe, expect, it, vi } from 'vitest';
import { FASES, TOTAL_DE_FASES } from '../src/motor/fases';
import { desenharCarregando } from '../src/motor/menus/mapa';

const escritos: string[] = [];
vi.mock('../src/motor/painel/fonte', () => ({ escrever: (_: unknown, texto: string) => escritos.push(texto) }));

/** Pincel que aceita qualquer traço. */
const pincel = (): CanvasRenderingContext2D => {
  const g: unknown = new Proxy(function () {}, {
    get: (_, nome) => (nome === 'canvas' ? { width: 1440, height: 1080 } : g),
    apply: () => g,
    set: () => true,
  });
  return g as CanvasRenderingContext2D;
};

vi.stubGlobal('document', { createElement: () => ({ getContext: pincel }) });
afterAll(() => vi.unstubAllGlobals());

describe('nome das fases', () => {
  it('o carregamento mostra o nome em inglês de cada uma', () => {
    const nomes = FASES.filter(f => !f.oculta).map(f => {
      escritos.length = 0;
      desenharCarregando(pincel(), 0.5, f.id);
      return escritos.at(-1);
    });
    expect(nomes).toEqual([
      'BOULEVARD', 'SNOWBOARD', 'DEEP SEA', 'REDWOODS', 'STUDIO', 'BRIDGE',
      'HIGHWAY', 'DRAGONFLY', 'FREE FALL', 'EARTHQUAKE', 'EARTH CORE',
    ]);
    expect(nomes).toHaveLength(TOTAL_DE_FASES);
  });

  it('nenhuma fica sem nome', () => {
    for (const f of FASES) expect(f.nome, f.id).toMatch(/^[A-Z]+( [A-Z]+)*$/);
  });
});
