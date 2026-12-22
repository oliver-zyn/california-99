import { describe, expect, it } from 'vitest';
import { PASSO } from '../src/motor/laco';
import { type ComandoDaPrancha, pontosDoPouso, type Pouso, Prancha } from '../src/fases/neve/prancha';
import { Relevo } from '../src/fases/neve/relevo';

const relevo = new Relevo(1);
const SOLTO: ComandoDaPrancha = { x: 0, y: 0, pular: false, pegada: false, encolher: false };

function descer(segundos: number, comando: Partial<ComandoDaPrancha>, p = nova()): Prancha {
  for (let i = 0; i < segundos * 60; i++) p.passo(PASSO, { ...SOLTO, ...comando });
  return p;
}
function nova(velocidade = 22, z = 120): Prancha {
  const p = new Prancha(relevo);
  p.por(relevo.centroEm(z), z, 0, velocidade);
  return p;
}

describe('prancha', () => {
  it('responde à curva em menos de um décimo de segundo', () => {
    const reta = descer(0.1, {});
    const direita = descer(0.1, { x: 1 });
    const esquerda = descer(0.1, { x: -1 });
    expect(reta.rumo - direita.rumo).toBeGreaterThan(0.08);
    expect(esquerda.rumo - reta.rumo).toBeGreaterThan(0.08);
  });

  it('vai para a direita da tela (X menor) com a seta para a direita', () => {
    expect(descer(0.8, { x: 1 }).posicao.x).toBeLessThan(descer(0.8, { x: -1 }).posicao.x - 8);
  });

  it('freia de verdade, mas não para no meio da descida', () => {
    const freada = descer(1.5, { y: -1 });
    expect(freada.rapidez).toBeLessThan(descer(1.5, {}).rapidez - 6);
    expect(descer(4, { y: -1 }).rapidez).toBeGreaterThan(1.5);
  });

  it('encolhida desce mais depressa, com um teto', () => {
    const livre = descer(6, {}).rapidez;
    const encolhida = descer(6, { encolher: true }).rapidez;
    expect(encolhida).toBeGreaterThan(livre + 1.5);
    expect(encolhida).toBeLessThan(45);
  });

  it('pula mais alto quanto mais o botão fica apertado', () => {
    const tempoNoAr = (segurar: number) => {
      const p = nova(16);
      let ar = 0;
      p.aoPousar = q => (ar ||= q.tempoNoAr);
      descer(segurar, { pular: true }, p);
      descer(2.5, {}, p);
      return ar;
    };
    const toque = tempoNoAr(0.05);
    expect(toque).toBeGreaterThan(0.45);
    expect(tempoNoAr(0.45)).toBeGreaterThan(toque + 0.2);
  });

  it('gira no ar e pousa alinhada', () => {
    const p = nova(20);
    let pouso: Pouso | null = null;
    p.aoPousar = q => (pouso ??= q);
    descer(0.45, { pular: true }, p);
    descer(0.03, {}, p);
    descer(0.6, { x: 1 }, p);
    descer(2, {}, p);
    expect(pouso!.giro).toBeGreaterThanOrEqual(180);
    expect(pouso!.torto).toBe(false);
    expect(pontosDoPouso(pouso!)).toBeGreaterThan(0);
  });

  it('nunca afunda na neve', () => {
    const p = nova(25);
    for (let i = 0; i < 1500; i++) {
      p.passo(PASSO, { ...SOLTO, x: Math.sin(i / 40), pular: i % 90 < 20 });
      expect(p.posicao.y).toBeGreaterThanOrEqual(relevo.altura(p.posicao.x, p.posicao.z) - 1e-6);
    }
  });
});

describe('pontos do pouso', () => {
  const base: Pouso = { impacto: 3, tempoNoAr: 0.8, giro: 0, mortais: 0, pegada: 0, torto: false, tombo: false };
  it('vale mais quanto mais difícil', () => {
    const p = (q: Partial<Pouso>) => pontosDoPouso({ ...base, ...q });
    expect(p({})).toBe(0);
    expect(p({ giro: 180 })).toBe(100);
    expect(p({ giro: 360 })).toBeGreaterThan(2 * p({ giro: 180 }));
    expect(p({ giro: 360, pegada: 0.5 })).toBeGreaterThan(p({ giro: 360 }));
    expect(p({ giro: 720, torto: true })).toBe(0);
    expect(p({ mortais: 1, tombo: true })).toBe(0);
  });
});
