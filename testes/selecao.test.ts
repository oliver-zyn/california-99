import { describe, expect, it } from 'vitest';
import { centroDoTitulo, descida } from '../src/motor/menus/selecao';
import { larguraInclinada } from '../src/motor/painel/fonte';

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
