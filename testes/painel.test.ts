import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PerspectiveCamera } from 'three';
import { Creditos } from '../src/fases/centro/creditos';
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
import { escrever, larguraDoTexto } from '../src/motor/painel/fonte';
import { CUBO, PainelJogo, vagaDoAviso, vagaDoBonus } from '../src/motor/painel/painel';
import { Placar } from '../src/motor/placar';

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
    ['créditos', () => preparar(new Creditos(), { tempo: 4 })],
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

describe('ensaio do painel no carregamento', () => {
  const criar = () => {
    const { conta, g } = criarPincel();
    const tela = { width: 1920, height: 1080, getContext: () => g } as unknown as HTMLCanvasElement;
    const painel = new PainelJogo(tela, new Placar());
    painel.linhas([['1', 'MAX']]);
    painel.localizar(-119, 37.6, new Oxigenio());
    /** Quantos riscos um quadro leva. */
    const quadro = () => {
      const antes = conta.riscos;
      painel.desenhar(1 / 60);
      return conta.riscos - antes;
    };
    return { painel, quadro };
  };

  it('desenha escondido o que a fase vai mostrar e não deixa rastro', async () => {
    const ensaiado = criar();
    const direto = criar();
    expect(ensaiado.quadro()).toBe(0);
    const pronto = ensaiado.painel.preparar();
    // Mais que um quadro da fase: tem também o instrumento que só entra depois, as cabeças e os letreiros.
    const riscos = ensaiado.quadro();
    ensaiado.quadro();
    await pronto;
    expect(ensaiado.quadro()).toBe(0);
    ensaiado.painel.visivel = direto.painel.visivel = true;
    const normal = direto.quadro();
    expect(riscos).toBeGreaterThan(normal);
    expect(ensaiado.quadro()).toBe(normal);
  });

  it('não prende o carregamento quando a aba está escondida e nada se desenha', async () => {
    const { painel, quadro } = criar();
    await painel.preparar();
    expect(quadro()).toBe(0);
  });
});

it('número que muda a cada quadro não cria imagem nova', () => {
  const { g } = criarPincel();
  const criar = vi.spyOn(document, 'createElement');
  const estilo = { altura: 26, cor: '#abc', fio: '#000' };
  escrever(g, '-0123456789.°', 0, 0, estilo);
  const antes = criar.mock.calls.length;
  expect(antes).toBeGreaterThan(0);
  for (let i = 0; i < 500; i++) escrever(g, (i * 7.3).toFixed(1), 0, 0, estilo);
  expect(criar.mock.calls.length).toBe(antes);
});

it('os algarismos ficam lado a lado, no lugar que o texto inteiro ocuparia', () => {
  const lugares = (texto: string, alinhar: 'esquerda' | 'centro' | 'direita') => {
    const { g } = criarPincel();
    const x: number[] = [];
    Object.assign(g, { drawImage: (_: unknown, onde: number) => x.push(onde) });
    escrever(g, texto, 300, 0, { altura: 60, alinhar });
    return x;
  };
  const esquerda = lugares('4071.5', 'esquerda');
  expect(esquerda).toHaveLength(6);
  // Cada um anda a largura da letra anterior e o espaço: o último para onde a palavra acaba.
  const letra = (c: string) => larguraDoTexto(c, 60);
  const espaco = larguraDoTexto('40', 60) - letra('4') - letra('0');
  [...'4071.'].forEach((c, i) => expect(esquerda[i + 1]! - esquerda[i]!).toBeCloseTo(letra(c) + espaco, 5));
  // Texto que não é número sai inteiro e serve de régua para o começo.
  for (const lado of ['esquerda', 'centro', 'direita'] as const) {
    const [palavra] = lugares('MAX', lado);
    const [numero] = lugares('4071.5', lado);
    const parte = { esquerda: 0, centro: 0.5, direita: 1 }[lado];
    expect(numero! - palavra!).toBeCloseTo((larguraDoTexto('MAX', 60) - larguraDoTexto('4071.5', 60)) * parte, 5);
  }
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

  it.each([300, 500, 800, 864, 1000])('com %i de largura, ainda sobra letra para ler e nada sai da tela', largura => {
    for (const vaga of [vagaDoAviso(largura), vagaDoBonus(largura), vagaDoBonus(largura, true)]) {
      expect(vaga.largura).toBeGreaterThanOrEqual(120);
      const [de, ate] = borda(vaga);
      expect(de).toBeGreaterThanOrEqual(0);
      expect(ate).toBeLessThanOrEqual(largura);
    }
  });
});
