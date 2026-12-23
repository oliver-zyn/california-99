import { afterEach, describe, expect, it, vi } from 'vitest';
import { type Comando, GERAIS, Indicacao, MOSTRA, TECLAS } from '../src/motor/controles';
import { EntradaJogo } from '../src/motor/entrada';
import { FASES } from '../src/motor/fases';
import { PASSO } from '../src/motor/laco';
import { CUBO, medirIndicacao } from '../src/motor/painel/painel';
import { correr, type Lido } from './robo';

/** O que a fase precisa ler para o comando fazer alguma coisa. */
const LE: Partial<Record<Comando, readonly Lido[]>> = {
  mover: ['x', 'y'], lados: ['x'], cima: ['y'], baixo: ['y'], cimaOuBaixo: ['y'], pular: ['pular'], acao: ['acao'], especial: ['especial'],
};
/** Letras que a fonte do jogo tem. As outras sairiam como um traço. */
const LETRAS = /^[A-Z0-9ÇÃÁÂÉÊÍÓÔÕÚ ←→↑↓-]+$/;
const modosDe = (id: string) => FASES.find(f => f.id === id)!.controles;

describe('controles de cada fase', () => {
  /** O segundo botão para a mesma coisa não vai para a tela. */
  const REPETIDOS: Record<string, Lido> = { floresta: 'especial' };

  it.each(FASES.map(f => f.id))('%s declara todos os seus modos, e só o que ela lê', async id => {
    // Modo não declarado lança erro na hora.
    const { lidos, modos } = await correr(id, 3);
    // O piloto da calçada nunca se deixa pegar; quem não pula nem empurra, sim.
    if (id === 'calcada') {
      const pego = await correr(id, 3, (_, { fase }) => ({ ...fase.piloto(), pular: false, acao: false }));
      for (const modo of pego.modos) modos.add(modo);
    }
    expect([...modos].sort()).toEqual(Object.keys(modosDe(id)).sort());
    const declarados = new Set(Object.values(modosDe(id)).flatMap(linhas => linhas.flatMap(([comando]) => LE[comando] ?? [])));
    for (const lido of declarados) expect(lidos).toContain(lido);
    // `pular` e `acao` também passam a abertura.
    for (const lido of lidos) if (lido !== 'pular' && lido !== 'acao' && lido !== REPETIDOS[id]) expect(declarados).toContain(lido);
  }, 60_000);

  it('diz cada comando uma vez, em textos curtos que a letra do jogo escreve', () => {
    for (const { id, controles } of FASES) {
      expect(Object.keys(controles).length, id).toBeGreaterThan(0);
      for (const [modo, linhas] of Object.entries(controles)) {
        const onde = `${id}, ${modo}`;
        expect(linhas.length, onde).toBeGreaterThan(0);
        const comandos = linhas.map(([comando]) => comando);
        expect(new Set(comandos).size, onde).toBe(comandos.length);
        for (const [comando, faz] of linhas) {
          expect(faz.length, `${onde}: ${faz}`).toBeLessThanOrEqual(20);
          expect(faz).toMatch(LETRAS);
          expect(comando in TECLAS, onde).toBe(true);
        }
      }
    }
    for (const { teclado, controle } of Object.values(TECLAS)) expect(teclado + controle).toMatch(LETRAS);
  });
});

describe('indicação dos controles', () => {
  const FICHA = { andar: [['mover', 'CORRER']], voar: [['pular', 'SUBIR']] } as const;
  const passar = (indicacao: Indicacao, segundos: number) => {
    for (let i = 0; i < Math.round(segundos / PASSO); i++) indicacao.passo(PASSO);
  };

  it('aparece quando ele recebe o comando, fica uns 6 s e volta quando o modo muda', () => {
    const indicacao = new Indicacao(FICHA, () => false);
    expect(indicacao.nivel).toBe(0);
    indicacao.modo('andar');
    passar(indicacao, 1);
    expect(indicacao.nivel).toBe(1);
    expect(indicacao.linhas()).toEqual(FICHA.andar);
    passar(indicacao, MOSTRA - 1.5);
    indicacao.modo('andar');
    expect(indicacao.nivel).toBeGreaterThan(0);
    passar(indicacao, 1);
    expect(indicacao.nivel).toBe(0);
    indicacao.modo('voar');
    passar(indicacao, 0.5);
    expect(indicacao.nivel).toBe(1);
    expect(indicacao.linhas()).toEqual(FICHA.voar);
  });

  it('não repete o modo que ele acabou de ler, mas lembra quem ficou muito tempo longe', () => {
    const indicacao = new Indicacao(FICHA, () => false);
    for (const modo of ['andar', 'voar']) {
      indicacao.modo(modo);
      passar(indicacao, 7);
    }
    indicacao.modo('andar');
    passar(indicacao, 0.5);
    expect(indicacao.nivel).toBe(0);
    indicacao.modo('voar');
    passar(indicacao, 60);
    indicacao.modo('andar');
    passar(indicacao, 0.5);
    expect(indicacao.nivel).toBe(1);
  });

  it('modo interrompido continua de onde parou, até ficar na tela o tempo de ler', () => {
    const indicacao = new Indicacao(FICHA, () => false);
    /** Segundos com a indicação à vista. */
    const ver = (modo: string, segundos: number) => {
      indicacao.modo(modo);
      let visto = 0;
      for (let i = 0; i < Math.round(segundos / PASSO); i++) {
        indicacao.passo(PASSO);
        if (indicacao.nivel > 0) visto += PASSO;
      }
      return visto;
    };
    ver('andar', 1);
    expect(ver('voar', 0.2)).toBeGreaterThan(0.15);
    expect(ver('andar', 20)).toBeCloseTo(MOSTRA - 1, 1);
    expect(ver('voar', 2.5)).toBeGreaterThan(2.4);
    ver('andar', 15);
    expect(ver('voar', 10)).toBeCloseTo(MOSTRA - 2.7, 1);
    ver('andar', 1);
    expect(ver('voar', 10)).toBe(0);
  });

  it('recusa modo fora da ficha e inclui o giro da câmera só quando a fase o usa', () => {
    let comOlhar = false;
    const indicacao = new Indicacao(FICHA, () => comOlhar);
    expect(() => indicacao.modo('nadar')).toThrow('nadar');
    indicacao.modo('andar');
    expect(indicacao.linhas()).toHaveLength(1);
    comOlhar = true;
    expect(indicacao.linhas().at(-1)![0]).toBe('olhar');
  });

  // 4:3, 16:10, 16:9 e 21:9, com 1080 de altura.
  it.each([1440, 1728, 1920, 2520])('com %i de largura, cabe entre o cubo e os pontos, acima da cabeça dele', largura => {
    for (const { id, controles } of FASES) {
      for (const modo of Object.keys(controles)) {
        for (const aparelho of ['teclado', 'controle'] as const) {
          const indicacao = new Indicacao(controles, () => true);
          const linhas = indicacao.linhas(modo).map(([c, faz]) => [TECLAS[c][aparelho], faz] as const);
          const m = medirIndicacao(linhas, largura);
          const onde = `${id}, ${modo}, ${aparelho}`;
          expect(m.x, onde).toBeGreaterThan(CUBO.x + CUBO.lado);
          // A coluna dos pontos e do relógio ocupa 277 a partir da margem.
          expect(m.x + m.largura, onde).toBeLessThanOrEqual(largura - 102 - 277);
          expect(m.escala, onde).toBeGreaterThan(0.6);
          // De costas, a pé, a cabeça mais alta passa dos 340; o carro começa nos 400.
          expect(m.y, onde).toBeGreaterThan(40);
          expect(m.y + m.altura, onde).toBeLessThan(id === 'carro' ? 400 : 345);
        }
      }
    }
  });

  it('os comandos gerais têm tecla nos dois aparelhos', () => {
    for (const [comando] of GERAIS) expect(Object.values(TECLAS[comando]).every(Boolean)).toBe(true);
  });
});

describe('aparelho na mão', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('segue o último usado: tecla, botão ou analógico direito, sem ligar para o controle parado na mesa', () => {
    const ouvintes: Record<string, (e: unknown) => void> = {};
    const alvo = { addEventListener: (nome: string, f: (e: unknown) => void) => (ouvintes[nome] = f) } as unknown as Window;
    const controle = { connected: true, axes: [0.05, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false })) };
    vi.stubGlobal('navigator', { getGamepads: () => [controle] });
    const entrada = new EntradaJogo(alvo);
    const teclar = () => ouvintes['keydown']!({ code: 'KeyD', target: null, preventDefault() {} });
    entrada.amostrar();
    expect(entrada.aparelho).toBe('teclado');
    controle.buttons[0]!.pressed = true;
    entrada.amostrar();
    expect(entrada.aparelho).toBe('controle');
    controle.buttons[0]!.pressed = false;
    teclar();
    entrada.amostrar();
    expect(entrada.aparelho).toBe('teclado');
    controle.axes[2] = -1;
    entrada.amostrar();
    expect(entrada.aparelho).toBe('controle');
    expect(entrada.olhar.x).toBe(-1);
    expect(entrada.mover.x).toBe(1);
  });
});
