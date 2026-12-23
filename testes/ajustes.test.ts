import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { gravarAjustes, lerAjustes } from '../src/motor/ajustes';

const CHAVE = 'california99.ajustes';
const guardado = new Map<string, string>();

beforeEach(() => {
  guardado.clear();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => guardado.get(k) ?? null,
    setItem: (k: string, v: string) => void guardado.set(k, v),
  });
});
afterEach(() => vi.unstubAllGlobals());

describe('ajustes', () => {
  it('voltam iguais na próxima visita, sempre na mesma chave', () => {
    const meus = { musica: 0.25, efeitos: 0, quatroPorTres: true, tremor: false, sensibilidade: 0.8, inverterY: true };
    gravarAjustes(meus);
    expect([...guardado.keys()]).toEqual([CHAVE]);
    expect(lerAjustes()).toEqual(meus);
  });

  it.each(['', '{quebrado', 'null', '[]', '{"musica":"alto","efeitos":null,"tremor":3}'])('usam o padrão com %j guardado', texto => {
    const padrao = lerAjustes();
    guardado.set(CHAVE, texto);
    expect(lerAjustes()).toEqual(padrao);
  });

  it('seguram volume fora da faixa e navegador sem armazenamento', () => {
    guardado.set(CHAVE, '{"musica":7,"efeitos":-2}');
    expect(lerAjustes()).toMatchObject({ musica: 1, efeitos: 0 });
    vi.stubGlobal('localStorage', undefined);
    expect(lerAjustes()).toMatchObject({ musica: 0.6, efeitos: 0.8 });
    expect(() => gravarAjustes(lerAjustes())).not.toThrow();
  });
});
