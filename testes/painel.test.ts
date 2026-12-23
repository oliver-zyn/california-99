import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PerspectiveCamera } from 'three';
import { Creditos } from '../src/fases/centro/creditos';
import { RadarDaRua } from '../src/fases/calcada/radar';
import { RadarDoCampo } from '../src/fases/flores/instrumento';
import { RadarDaMata } from '../src/fases/floresta/radar';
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
import { escrever, escreverNumero, larguraDoTexto, larguraInclinada } from '../src/motor/painel/fonte';
import { CUBO, medirLinhas, PainelJogo, vagaDoAviso, vagaDoBonus } from '../src/motor/painel/painel';
import { Placar } from '../src/motor/placar';

// O desenho segue o mesmo; dá para saber o que foi escrito, onde e com que letra.
vi.mock('../src/motor/painel/fonte', async original => {
  const fonte = await original<typeof import('../src/motor/painel/fonte')>();
  return { ...fonte, escrever: vi.fn(fonte.escrever), escreverNumero: vi.fn(fonte.escreverNumero) };
});

/** Pincel de mentira: conta os riscos, sabe quanto está esticado e recusa número que não existe. */
function criarPincel() {
  const conta = { riscos: 0, guardados: 0 };
  let escala = [1, 1];
  const pilha: number[][] = [];
  const g = new Proxy({} as Record<string | symbol, unknown>, {
    get(alvo, nome) {
      if (nome in alvo) return alvo[nome];
      return (...args: unknown[]) => {
        for (const a of args) if (typeof a === 'number' && !Number.isFinite(a)) throw new Error(`${String(nome)} recebeu ${a}`);
        if (nome === 'save') conta.guardados = pilha.push(escala);
        if (nome === 'restore') {
          escala = pilha.pop() ?? escala;
          conta.guardados--;
        }
        if (nome === 'scale') escala = [escala[0]! * (args[0] as number), escala[1]! * (args[1] as number)];
        if (nome === 'setTransform') escala = [args[0] as number, args[3] as number];
        if (['fill', 'stroke', 'fillRect', 'drawImage'].includes(String(nome))) conta.riscos++;
        if (String(nome).startsWith('create')) return { addColorStop() {} };
        if (nome === 'measureText') return { width: 10 };
        if (nome === 'getTransform') return { a: escala[0], b: 0, c: 0, d: escala[1] };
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

it.each([['escrever', escrever], ['escreverNumero', escreverNumero]] as const)('com %s, a mancha escura fica atrás de todas as letras e não as muda de lugar', (_, funcao) => {
  const desenhos = (sombra?: string) => {
    const { g } = criarPincel();
    const lista: { meio: number; alto: number }[] = [];
    Object.assign(g, { drawImage: (...[, x, , l, a]: [unknown, number, number, number, number]) => lista.push({ meio: x + l / 2, alto: a }) });
    funcao(g, '40:13', 300, 0, { altura: 60, sombra });
    return lista;
  };
  const [sem, com] = [desenhos(), desenhos('#000')];
  expect(com).toHaveLength(sem.length * 2);
  expect(com.slice(sem.length)).toEqual(sem);
  com.slice(0, sem.length).forEach((mancha, i) => {
    expect(mancha.meio).toBeCloseTo(sem[i]!.meio, 5);
    // Sobra para ela se desfazer antes da beira da imagem, senão vira caixa.
    expect(mancha.alto).toBeGreaterThanOrEqual(sem[i]!.alto + 60 * 0.9);
  });
});

describe('painel num monitor de 240 Hz', () => {
  const HZ = 240;
  const criar = () => {
    const { g } = criarPincel();
    const placar = new Placar();
    const painel = new PainelJogo({ width: 1920, height: 1080, getContext: () => g } as unknown as HTMLCanvasElement, placar);
    painel.visivel = true;
    /** Quantas imagens cada quadro cria. */
    const correr = (segundos: number, dt = 1 / HZ) =>
      Array.from({ length: Math.round(segundos / dt) }, () => {
        const criou = vi.spyOn(document, 'createElement');
        painel.desenhar(dt);
        const vezes = criou.mock.calls.length;
        criou.mockRestore();
        return vezes;
      }).reduce((soma, n) => soma + n, 0);
    return { painel, placar, g, correr };
  };

  it('troca o mapa pelo radar sem refazer as letras a cada largura do quadro', async () => {
    const { painel, correr } = criar();
    const radar = Object.assign(new Radar(), { rumo: 90 });
    painel.localizar(-119, 37.6, radar);
    painel.visivel = false;
    const pronto = painel.preparar();
    correr(3 / HZ);
    await pronto;
    painel.visivel = true;
    correr(4.1);
    expect(correr(1)).toBe(0);
  });

  it('o BONUS e os pontos crescem sem criar uma imagem por tamanho', () => {
    const { painel, placar, correr } = criar();
    placar.somar(98765);
    painel.bonus('STAR +250');
    // Uma por letreiro e uma por algarismo, cada uma com o seu rascunho.
    expect(correr(1.5)).toBeLessThanOrEqual((2 + 10) * 2);
  });

  it('os pontos sobem no mesmo tempo em qualquer monitor', () => {
    const quando = (hz: number) => {
      const { painel, placar } = criar();
      const visto: string[] = [];
      const mostrar = vi.spyOn(String.prototype, 'padStart').mockImplementation(function (this: string) {
        visto.push(String(this));
        return String(this);
      });
      placar.somar(30);
      let quadros = 0;
      while (!visto.includes('30') && quadros < hz * 5) {
        painel.desenhar(1 / hz);
        quadros++;
      }
      mostrar.mockRestore();
      return quadros / hz;
    };
    const base = quando(60);
    expect(base).toBeGreaterThan(0.1);
    expect(base).toBeLessThan(1);
    for (const hz of [144, 240]) expect(Math.abs(quando(hz) - base)).toBeLessThan(0.03);
  });

  /** Os valores com que o instrumento foi desenhado em cada quarto de passo. */
  const espiar = <T extends Instrumento>(instrumento: T, ler: (i: T) => number, passo: () => void) => {
    const { painel } = criar();
    const visto: number[] = [];
    const desenhar = instrumento.desenhar.bind(instrumento);
    instrumento.desenhar = (g: CanvasRenderingContext2D, dt: number) => {
      visto.push(ler(instrumento));
      desenhar(g, dt);
    };
    painel.instrumento(instrumento);
    painel.desenhar(1);
    visto.length = 0;
    painel.antesDoPasso();
    passo();
    for (const alfa of [0, 0.25, 0.5, 0.75]) painel.desenhar(1 / HZ, alfa);
    return visto;
  };

  it('a bússola do radar anda entre dois passos, também ao cruzar o norte', () => {
    const radar = Object.assign(new Radar(), { rumo: 358 });
    const visto = espiar(radar, r => r.rumo, () => (radar.rumo = 2));
    [-2, -1, 0, 1].forEach((grau, i) => expect(visto[i]).toBeCloseTo(grau));
    expect(radar.rumo).toBe(2);
  });

  it('contatos e paredes do radar andam juntos, e quem entrou agora já nasce no lugar', () => {
    const parede = (x: number) => [x, -5, x, 5] as const;
    const radar = Object.assign(new RadarDaRua(), { contatos: [{ x: 4, z: 8, raio: 1 }], paredes: [parede(4)] });
    const lista = { contatos: [{ x: 3, z: 8, raio: 1 }, { x: 30, z: 1, raio: 1 }], paredes: [parede(3)] };
    const vistos: number[][] = [];
    espiar(radar, r => vistos.push([r.contatos[0]!.x, (r as RadarDaRua).paredes[0]![0], r.contatos.at(-1)!.x]), () => Object.assign(radar, lista));
    expect(vistos.slice(-4)).toEqual([[4, 4, 30], [3.75, 3.75, 30], [3.5, 3.5, 30], [3.25, 3.25, 30]]);
    expect(radar.contatos).toBe(lista.contatos);
  });

  it('quem sai do alcance não empresta o lugar para o vizinho', () => {
    const [a, b, c] = [0, 1.5, 3].map(x => ({ x, z: 5, raio: 0.55, tipo: 'pessoa' as const }));
    const radar = Object.assign(new Radar(), { contatos: [a!, b!, c!] });
    const vistos: number[][] = [];
    const ler = (r: Radar) => vistos.push(r.contatos.map(p => p.x));
    // `a` saiu, `b` ficou parado, `c` andou, e entrou alguém ao lado dele.
    espiar(radar, ler, () => (radar.contatos = [{ ...b! }, { ...c!, x: 3.4 }, { ...c!, x: 4.2 }]));
    [[1.5, 3, 4.2], [1.5, 3.1, 4.2], [1.5, 3.2, 4.2], [1.5, 3.3, 4.2]].forEach((x, i) => x.forEach((v, k) => expect(vistos.at(i - 4)![k]).toBeCloseTo(v)));
  });

  it('numa curva fechada cada ponto do radar continua sendo ele mesmo', () => {
    const roda = (graus: number) => Array.from({ length: 30 }, (_, i) => {
      const rumo = ((i * 5 - graus) * Math.PI) / 180;
      return { x: Math.sin(rumo) * 14, z: Math.cos(rumo) * 14, raio: 1, tipo: 'pessoa' as const };
    });
    const radar = Object.assign(new Radar(), { rumo: 350, contatos: roda(0) });
    const antes = radar.contatos;
    const vistos: Radar['contatos'][] = [];
    // Quatro graus: o vizinho de trás chega mais perto que o próprio ponto. O primeiro da lista saiu.
    espiar(radar, r => vistos.push(r.contatos), () => Object.assign(radar, { rumo: 354, contatos: roda(4).slice(1) }));
    vistos.at(-4)!.forEach((p, i) => {
      expect(p.x).toBeCloseTo(antes[i + 1]!.x);
      expect(p.z).toBeCloseTo(antes[i + 1]!.z);
    });
  });

  it('no radar que não gira com a bússola, virar não troca os pontos', () => {
    const fila = (anda: number) => Array.from({ length: 12 }, (_, i) => ({ x: i * 0.9 - 5, z: 12 + anda, raio: 0.55, tipo: 'pessoa' as const }));
    const radar = Object.assign(new Radar(), { rumo: 0, contatos: fila(0) });
    const vistos: Radar['contatos'][] = [];
    // Quatro graus a doze metros levariam cada ponto para perto do vizinho. O primeiro da fila saiu.
    espiar(radar, r => vistos.push(r.contatos), () => Object.assign(radar, { rumo: 4, contatos: fila(0.2).slice(1) }));
    vistos.at(-4)!.forEach((p, i) => {
      expect(p.x).toBeCloseTo(fila(0)[i + 1]!.x);
      expect(p.z).toBeCloseTo(12);
    });
  });

  it('os trilhos do radar andam entre dois passos, cada um com os seus pontos', () => {
    const trilho = (x: number, z: number) => Array.from({ length: 6 }, (_, i) => [x, i * 2.5 + z] as const);
    const radar = Object.assign(new RadarDaMata(), { trilhos: [trilho(-0.9, 0), trilho(0.9, 0)] });
    const vistos: RadarDaMata['trilhos'][] = [];
    // O primeiro ponto de cada lado ficou para trás.
    espiar(radar, r => vistos.push(r.trilhos), () => (radar.trilhos = [trilho(-0.9, -0.4).slice(1), trilho(0.9, -0.4).slice(1)]));
    [0, 0.25, 0.5, 0.75].forEach((alfa, quadro) => {
      const lados = vistos.at(quadro - 4)!;
      expect(lados.map(l => l.length)).toEqual([5, 5]);
      lados.forEach((lado, n) => lado.forEach(([x, z], i) => {
        expect(x).toBeCloseTo(n ? 0.9 : -0.9);
        expect(z).toBeCloseTo((i + 1) * 2.5 - 0.4 * alfa);
      }));
    });
  });

  it('o radar anda também quando a fase refaz a mesma lista', () => {
    const contatos = [{ x: 2, z: 5, raio: 1 }];
    const radar = Object.assign(new Radar(), { contatos });
    const visto = espiar(radar, r => r.contatos[0]!.x, () => {
      contatos.length = 0;
      contatos.push({ x: 3, z: 5, raio: 1 });
    });
    expect(visto).toEqual([2, 2.25, 2.5, 2.75]);
  });

  it.each<[string, Instrumento, string]>([
    ['o ponteiro do velocímetro', new Velocimetro(), 'velocidade'],
    ['a régua da malha', new Malha(() => 0), 'nivel'],
    ['a cunha do oxigênio', new Oxigenio(), 'oxigenio'],
    ['a cunha da profundidade', new Oxigenio(), 'profundidade'],
    ['o ponto do corte da Terra', new CorteDaTerra(), 'avanco'],
    ['a agulha de equilíbrio da ponte', new MalhaDaPonte(), 'tombo'],
  ])('%s anda entre dois passos', (_, instrumento, campo) => {
    const valores = instrumento as unknown as Record<string, number>;
    valores[campo] = 0.2;
    const visto = espiar(instrumento, () => valores[campo]!, () => (valores[campo] = 0.6));
    [0.2, 0.3, 0.4, 0.5].forEach((v, i) => expect(visto[i]).toBeCloseTo(v));
    expect(valores[campo]).toBe(0.6);
  });

  it('na troca, o instrumento que sai também anda entre dois passos', () => {
    const { painel } = criar();
    const velho = new Velocimetro();
    const visto: number[] = [];
    velho.desenhar = () => void visto.push(velho.velocidade);
    painel.instrumento(velho);
    painel.desenhar(1);
    painel.instrumento(new Radar());
    visto.length = 0;
    painel.antesDoPasso();
    velho.velocidade = 40;
    for (const alfa of [0, 0.25, 0.5, 0.75]) painel.desenhar(1 / HZ, alfa);
    expect(visto).toEqual([0, 10, 20, 30]);
  });

  it('a letra ampliada usa uma imagem só, mesmo quando o tamanho normal cai em meio pixel', () => {
    const { g } = criarPincel();
    g.setTransform(0.95, 0, 0, 0.95, 0, 0);
    const imagens = new Set<unknown>();
    Object.assign(g, { drawImage: (imagem: unknown) => imagens.add(imagem) });
    for (let i = 0; i <= 400; i++) {
      const ampliado = 1 + (i / 400) * 0.08;
      escrever(g, 'MEIO', 0, 0, { altura: 50 * ampliado, ampliado });
    }
    expect(imagens.size).toBe(1);
  });

  it('a esfera gira entre dois passos pelo lado curto', () => {
    const esfera = Object.assign(new Esfera(), { rolagem: 3.1 });
    const visto = espiar(esfera, e => e.rolagem, () => (esfera.rolagem = -3.1));
    const falta = 2 * Math.PI - 6.2;
    visto.forEach((v, i) => expect(v).toBeCloseTo(-3.1 - falta * (1 - i / 4)));
    expect(esfera.rolagem).toBe(-3.1);
  });

  it('o papel do sismógrafo desce em todo quadro', () => {
    const papel = Object.assign(new Sismografo(), { forca: 6 });
    const { g } = criarPincel();
    papel.desenhar(g, 1);
    const alturas = Array.from({ length: 12 }, () => {
      const y: number[] = [];
      Object.assign(g, { lineTo: (_: number, onde: number) => y.push(onde) });
      papel.desenhar(g, 1 / HZ);
      // A leitura mais nova, no alto do papel.
      return y.at(-1)!;
    });
    // A cada leitura nova o traço recomeça um degrau acima; fora isso, desce sempre o mesmo tanto.
    const degrau = 1.75;
    const anda = alturas.slice(1).map((y, i) => (((y - alturas[i]!) % degrau) + degrau) % degrau);
    for (const a of anda) expect(a).toBeCloseTo((90 / HZ) * degrau, 6);
  });
});

it('a fase esconde o cubo, e na seguinte ele volta', () => {
  const painel = new PainelJogo({ width: 1920, height: 1080, getContext: () => criarPincel().g } as unknown as HTMLCanvasElement, new Placar());
  expect(painel.comCubo).toBe(true);
  painel.cubo(false);
  expect(painel.comCubo).toBe(false);
  // O motor zera o painel ao abrir cada fase.
  painel.zerar();
  expect(painel.comCubo).toBe(true);
});

describe('letreiros do painel', () => {
  it('a indicação dos controles dá lugar ao aviso grande e volta depois dele', () => {
    const { g } = criarPincel();
    const painel = new PainelJogo({ width: 1920, height: 1080, getContext: () => g } as unknown as HTMLCanvasElement, new Placar());
    painel.visivel = true;
    painel.indicacao = { linhas: [['E', 'ROLAR']], nivel: 1 };
    /** Opacidade com que a linha saiu no último quadro. */
    const opaca = (segundos: number) => {
      let alfa = 0;
      vi.mocked(escrever).mockImplementation((g, texto) => void (texto === 'ROLAR' && (alfa = g.globalAlpha)));
      for (let i = 0; i < segundos * 60; i++) {
        alfa = 0;
        painel.desenhar(1 / 60);
      }
      return alfa;
    };
    expect(opaca(1)).toBeGreaterThan(0.95);
    painel.aviso('DODGE!', 1.6);
    expect(painel.comAviso).toBe(true);
    expect(opaca(0.5)).toBeLessThan(0.02);
    expect(opaca(2)).toBeGreaterThan(0.95);
    expect(painel.comAviso).toBe(false);
    vi.mocked(escrever).mockReset();
  });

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

/** Opacidade de uma cor `rgba(...)`; sem cor, zero. */
const opacidade = (cor = 'rgba(0,0,0,0)') => Number(/,([\d.]+)\)$/.exec(cor)![1]);

describe('texto do painel', () => {
  it('tudo o que se lê tem uma mancha escura atrás: pontos, relógio e os textos de cada quadro', () => {
    const painel = new PainelJogo({ width: 1440, height: 1080, getContext: () => criarPincel().g } as unknown as HTMLCanvasElement, new Placar());
    painel.visivel = true;
    vi.mocked(escreverNumero).mockClear();
    painel.desenhar(1);
    const numeros = vi.mocked(escreverNumero).mock.calls;
    expect(numeros.map(c => c[1])).toEqual(expect.arrayContaining([expect.stringMatching(/^\d{5}$/), expect.stringMatching(/^\d+:\d\d$/)]));
    vi.mocked(escrever).mockClear();
    for (const quadro of [new Malha(() => 0), new Radar(), new Oxigenio(), new Sismografo(), new CorteDaTerra()]) quadro.desenhar(criarPincel().g, 1 / 60);
    const velocimetro = new Velocimetro();
    velocimetro.desenhar(criarPincel().g);
    const textos = vi.mocked(escrever).mock.calls;
    for (const texto of ['ANGLE', 'SPEED', 'MPH', 'RPM', 'OXYGEN', 'DEPTH']) expect(textos.map(c => c[1])).toContain(texto);
    for (const [, texto, , , estilo] of [...numeros, ...textos]) {
      // Os traços do velocímetro têm o mostrador atrás.
      if (estilo.altura > 11) expect(opacidade(estilo.sombra), `${texto} some no fundo claro`).toBeGreaterThanOrEqual(0.5);
    }
  });

  it('o prejuízo cabe na largura do cubo e não muda de tamanho ao passar de 10 bilhões', () => {
    const linhas = (prejuizo: string) => [['HLWOOD', 'EPICNTR'], [prejuizo, 'DAMAGE'], ['110.0', 'THRUST']] as const;
    const m = medirLinhas(linhas('$10.02BIL'));
    expect(m.valor - larguraInclinada('$10.02BIL', 26 * m.escala)).toBeGreaterThanOrEqual(CUBO.x);
    expect(m.rotulo + larguraInclinada('EPICNTR', 26 * m.escala)).toBeLessThanOrEqual(CUBO.x + CUBO.lado + 1);
    expect(m.escala).toBeGreaterThan(0.65);
    for (const outro of ['$0.54BIL', '$9.99BIL', '$11.11BIL']) expect(medirLinhas(linhas(outro))).toEqual(m);
  });

  it('as linhas do terremoto ficam entre o cubo e o título, com rótulos e título cheios', () => {
    const painel = new PainelJogo({ width: 1440, height: 1080, getContext: () => criarPincel().g } as unknown as HTMLCanvasElement, new Placar());
    painel.visivel = true;
    const linhas = [['HLWOOD', 'EPICNTR'], ['$10.02BIL', 'DAMAGE'], ['110.0', 'THRUST'], ['01:17', 'DURATN']] as const;
    painel.linhas(linhas);
    painel.instrumento(new Sismografo());
    vi.mocked(escrever).mockClear();
    painel.desenhar(1);
    const escrito = (texto: string) => {
      const [, , , y, estilo] = vi.mocked(escrever).mock.calls.find(c => c[1] === texto)!;
      return { y, ...estilo };
    };
    const titulo = escrito('RICHTER');
    for (const texto of ['RICHTER', ...linhas.flat()]) expect(opacidade(escrito(texto).sombra), `${texto} some no fundo claro`).toBeGreaterThanOrEqual(0.5);
    expect(titulo).toMatchObject({ cor: '#ffffff' });
    expect(titulo.tipo ?? 'cheia').toBe('cheia');
    for (const [valor, rotulo] of linhas) {
      const [v, r] = [escrito(valor), escrito(rotulo)];
      expect(r.tipo ?? 'cheia', rotulo).toBe('cheia');
      expect(r.y, rotulo).toBe(v.y);
      expect(r.y, rotulo).toBeGreaterThan(CUBO.y + CUBO.lado);
      expect(r.y + r.altura, rotulo).toBeLessThan(titulo.y);
    }
  });

  it('número comum fica do tamanho do clipe', () => {
    for (const valor of ['240.1', '16980', '00:59', '-12°', '75.00', '659.7', '01:35']) {
      expect(medirLinhas([[valor, 'ALTITUDE']]).escala, valor).toBe(1);
    }
  });

  it('cada número do velocímetro fica centrado no seu traço e longe do vizinho', () => {
    const { g } = criarPincel();
    const letreiros: { x: number; y: number; algarismos: { de: number; ate: number }[] }[] = [];
    let aqui = { x: 0, y: 0 };
    let escala = 1;
    let algarismos: { de: number; ate: number }[] = [];
    Object.assign(g, {
      translate: (x: number, y: number) => (aqui = { x, y }),
      scale: (x: number) => (escala = x),
      // Cada algarismo é uma imagem com margem de meia altura de cada lado: a altura dela é duas vezes a da letra.
      drawImage: (_: unknown, x: number, _y: number, largura: number, altura: number) =>
        algarismos.push({ de: x + altura / 4, ate: x + largura - altura / 4 }),
      restore: () => {
        if (algarismos.length) letreiros.push({ ...aqui, algarismos });
        algarismos = [];
      },
    });
    new Velocimetro().desenhar(g);
    const numeros = letreiros.slice(0, 8).map(({ x, y, algarismos: a }) => ({ x, y, de: a[0]!.de, ate: a.at(-1)!.ate, quantos: a.length }));
    // Os três algarismos aparecem, inclusive o 1.
    expect(numeros.map(n => n.quantos)).toEqual([2, 2, 2, 2, 3, 3, 3, 3]);
    numeros.forEach((n, i) => {
      // O traço passa pelo zero de cada letreiro.
      expect(Math.abs(n.de + n.ate) / 2, `centro do ${i * 20 + 20}`).toBeLessThan(1);
      const antes = numeros[i - 1];
      if (!antes) return;
      const vao = Math.hypot(n.x - antes.x, n.y - antes.y);
      expect(vao - ((n.ate - n.de + antes.ate - antes.de) / 2) * escala, `folga antes do ${i * 20 + 20}`).toBeGreaterThan(5);
    });
  });
});
