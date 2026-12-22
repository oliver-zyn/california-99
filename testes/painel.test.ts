import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PerspectiveCamera } from 'three';
import { RadarDoCampo } from '../src/fases/flores/instrumento';
import { MalhaDaPonte } from '../src/fases/ponte/instrumento';
import {
  CorteDaTerra,
  Esfera,
  type Instrumento,
  Malha,
  Mapa,
  Oxigenio,
  Radar,
  Sismografo,
  Velocimetro,
} from '../src/motor/painel/instrumentos';
import { CUBO, vagaDoAviso, vagaDoBonus } from '../src/motor/painel/painel';

/** Pincel de mentira: conta os riscos e recusa número que não existe. */
function criarPincel() {
  const conta = { riscos: 0, guardados: 0 };
  const g = new Proxy({} as Record<string | symbol, unknown>, {
    get(alvo, nome) {
      if (nome in alvo) return alvo[nome];
      return (...args: unknown[]) => {
        for (const a of args) if (typeof a === 'number' && !Number.isFinite(a)) throw new Error(`${String(nome)} recebeu ${a}`);
        if (nome === 'save') conta.guardados++;
        if (nome === 'restore') conta.guardados--;
        if (['fill', 'stroke', 'fillRect', 'drawImage'].includes(String(nome))) conta.riscos++;
        if (String(nome).startsWith('create')) return { addColorStop() {} };
        if (nome === 'measureText') return { width: 10 };
        if (nome === 'getTransform') return { a: 1, b: 0 };
        return undefined;
      };
    },
  });
  return { conta, g: g as unknown as CanvasRenderingContext2D };
}

beforeEach(() => {
  vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, style: {}, getContext: () => criarPincel().g }) });
});
afterEach(() => vi.unstubAllGlobals());

const preparar = <T extends Instrumento>(i: T, valores: Partial<T>): T => Object.assign(i, valores);

describe('instrumentos do painel', () => {
  const todos: [string, () => Instrumento][] = [
    ['mapa', () => new Mapa(-119, 37.6)],
    ['malha', () => preparar(new Malha((x, z) => Math.sin(x) + z * 0.1), { angulo: 200, velocidade: 80 })],
    ['malha da ponte', () => preparar(new MalhaDaPonte(), { camera: new PerspectiveCamera(), tombo: 0.9 })],
    ['radar do campo', () => preparar(new RadarDoCampo(), { rumo: 200, x: -31, z: 900, contatos: [{ x: 3, z: 9, raio: 1 }] })],
    ['radar', () => preparar(new Radar(), { rumo: 2 })],
    ['oxigênio', () => preparar(new Oxigenio(), { oxigenio: 0, profundidade: 1 })],
    ['velocímetro', () => preparar(new Velocimetro(), { velocidade: 200, giro: 1 })],
    ['esfera', () => preparar(new Esfera(), { arfagem: 1.4, rolagem: -2, rumo: 7 })],
    ['sismógrafo', () => preparar(new Sismografo(), { forca: 10 })],
    ['corte da Terra', () => preparar(new CorteDaTerra(), { avanco: 1, profundidade: 6371 })],
  ];
  it.each(todos)('%s desenha parado, andando e depois de uma travada', (_, criar) => {
    const instrumento = criar();
    for (const dt of [0, 1 / 60, 0.25]) {
      const { conta, g } = criarPincel();
      instrumento.desenhar(g, dt);
      expect(conta.riscos).toBeGreaterThan(0);
      expect(conta.guardados).toBe(0);
    }
  });

  it('o sismógrafo não trava depois de dez minutos em segundo plano', () => {
    const riscar = vi.spyOn(Array.prototype, 'unshift');
    new Sismografo().desenhar(criarPincel().g, 600);
    const vezes = riscar.mock.calls.length;
    riscar.mockRestore();
    expect(vezes).toBeLessThan(200);
  });
});

describe('letreiros do painel', () => {
  const borda = ({ x, largura }: { x: number; largura: number }) => [x - largura / 2, x + largura / 2] as const;
  // 4:3, 16:10, 16:9 e 21:9, com 1080 de altura.
  it.each([1440, 1728, 1920, 2520])('com %i de largura, não tapam quem joga, o cubo nem as cabeças', largura => {
    for (const comCabecas of [false, true]) {
      const [de, ate] = borda(vagaDoBonus(largura, comCabecas));
      expect(ate - de).toBeGreaterThan(200);
      expect(de).toBeGreaterThan(CUBO.x + CUBO.lado);
      expect(ate).toBeLessThanOrEqual(largura - (comCabecas ? 102 + 152 : 102));
      expect(ate <= largura / 2 - 150 || de >= largura / 2 + 150).toBe(true);
    }
    const [de, ate] = borda(vagaDoAviso(largura));
    expect((de + ate) / 2).toBe(largura / 2);
    expect(ate - de).toBeGreaterThan(300);
    expect(de).toBeGreaterThan(CUBO.x + CUBO.lado);
    // Os pontos e o relógio ocupam 330 à direita.
    expect(ate).toBeLessThanOrEqual(largura - 102 - 330);
  });
});
