import { afterEach, describe, expect, it, vi } from 'vitest';
import { centroDoTitulo, descida, ORDEM, Selecao } from '../src/motor/menus/selecao';
import type { Elenco } from '../src/motor/modelos';
import { larguraInclinada } from '../src/motor/painel/fonte';
import { Personagem } from '../src/motor/personagem';
import type { IdPersonagem } from '../src/motor/tipos';

/** Onde o player começa, no quadro de 1440, a partir dos pixels da tela. */
const livre = (l: number, a: number, player: number) => (player * 1080) / a - ((l / a) * 1080) / 2 + 720;

describe('título da seleção', () => {
  const meia = larguraInclinada('PLAYER SELECT', 72) / 2;

  it('fica no meio quando o player não chega nele', () => {
    expect(centroDoTitulo()).toBe(724);
    expect(centroDoTitulo(livre(1280, 720, 1012))).toBe(724);
    expect(centroDoTitulo(livre(1920, 1080, 1652))).toBe(724);
  });

  it('sai de baixo do player em 640 × 480, sem sair da tela', () => {
    const borda = livre(640, 480, 440);
    const centro = centroDoTitulo(borda);
    expect(centro + meia).toBeLessThan(borda);
    expect(centro - meia).toBeGreaterThan(0);
  });

  it('só onde o player desce até os atributos a seleção desce junto', () => {
    expect(descida()).toBe(0);
    expect(descida({ fundo: (212 * 1080) / 720 })).toBe(0);
    // Os atributos começam em 455.
    const fundo = (200 * 1080) / 480;
    expect(455 + descida({ fundo })).toBeGreaterThan(fundo + 20);
  });
});

describe('passagem ao abrir a seleção', () => {
  const abrir = (passar: boolean) => {
    const selecao = new Selecao({ criar: (id: IdPersonagem) => new Personagem(id) } as unknown as Elenco);
    selecao.iniciar(passar);
    /** Quem apareceu, na ordem. */
    const correr = (segundos: number) => {
      const vistos = [selecao.atual];
      for (let t = 0; t < segundos; t += 1 / 60) if (selecao.passar(1 / 60)) vistos.push(selecao.atual);
      return vistos;
    };
    return { selecao, correr };
  };

  it('mostra os quatro, um por um, e para nos quatro juntos', () => {
    const { selecao, correr } = abrir(true);
    expect(correr(9)).toEqual([...ORDEM.slice(1), 'elenco']);
    expect(correr(30)).toEqual(['elenco']);
    selecao.virar(1);
    expect(selecao.atual).toBe('ray');
  });

  it('qualquer tecla a interrompe em quem está na tela', () => {
    const { selecao, correr } = abrir(true);
    correr(3);
    expect(selecao.atual).toBe('buck');
    selecao.pararDePassar();
    expect(correr(30)).toEqual(['buck']);
    for (const mexer of [() => selecao.virar(-1), () => selecao.confirmar()]) {
      selecao.iniciar(true);
      mexer();
      expect(correr(30)).toHaveLength(1);
    }
  });

  it('sem passagem fica onde estava', () => {
    const { selecao, correr } = abrir(false);
    selecao.virar(-1);
    selecao.iniciar();
    expect(correr(30)).toEqual(['milo']);
  });
});

describe('ensaio da seleção no carregamento', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('desenha as cinco opções fora da tela, que está mostrando o carregamento', () => {
    const folha = () => {
      const tela: Record<string, unknown> = { width: 0, height: 0 };
      const g = new Proxy({} as Record<string | symbol, unknown>, {
        get: (alvo, nome) => alvo[nome] ?? (nome === 'canvas' ? tela : nome === 'getTransform' ? () => ({ a: 1, b: 0, c: 0, d: 1 }) : () => undefined),
      });
      return Object.assign(tela, { getContext: () => g });
    };
    vi.stubGlobal('document', { createElement: folha });
    const selecao = new Selecao({ criar: (id: IdPersonagem) => new Personagem(id) } as unknown as Elenco);
    const render = vi.fn();
    const daTela = vi.fn();
    selecao.preparar({ render } as never, { width: 640, height: 480, getContext: daTela } as never);
    expect(render).toHaveBeenCalledTimes(ORDEM.length);
    expect(daTela).not.toHaveBeenCalled();
    expect(selecao.atual).toBe(ORDEM[0]);
  });
});
