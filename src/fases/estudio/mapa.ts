import { Sorteio } from '../../motor/sorteio';
import type { Solido } from '../calcada/mundo';

export type IdSala = 'patio' | 'espaco' | 'cozinha' | 'castelo' | 'atelie';

export interface Sala {
  id: IdSala;
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  /** Altura das paredes que se veem, em metros. */
  alto: number;
}

/** Cada cenário é um retângulo; o pátio corre em +Z e a direita da tela, de quem entra, é -X. */
export const SALAS: Record<IdSala, Sala> = {
  patio: { id: 'patio', x0: -7, x1: 7, z0: -16, z1: 186, alto: 12 },
  espaco: { id: 'espaco', x0: -62, x1: -7, z0: 150, z1: 192, alto: 9 },
  cozinha: { id: 'cozinha', x0: -72, x1: -46, z0: 192, z1: 246, alto: 7 },
  castelo: { id: 'castelo', x0: -46, x1: 34, z0: 226, z1: 242, alto: 8 },
  atelie: { id: 'atelie', x0: 8, x1: 44, z0: 242, z1: 284, alto: 9 },
};

export interface Porta {
  x: number;
  z: number;
  /** A parede corta em X ou em Z. */
  eixo: 'x' | 'z';
  vao: number;
  de: IdSala;
  para: IdSala;
}

export const PORTAS: readonly Porta[] = [
  { x: -7, z: 170, eixo: 'x', vao: 4.2, de: 'patio', para: 'espaco' },
  { x: -56, z: 192, eixo: 'z', vao: 4.2, de: 'espaco', para: 'cozinha' },
  { x: -46, z: 234, eixo: 'x', vao: 4.2, de: 'cozinha', para: 'castelo' },
  { x: 24, z: 242, eixo: 'z', vao: 4.6, de: 'castelo', para: 'atelie' },
];

export const CANCELA = 31;
export const CAVALETE = { x: 24, z: 280 } as const;
export const CHEGADA = { x: 24, z: 277, raio: 2.7 } as const;

/** Linha que liga a entrada ao cavalete: dela saem o rumo da câmera e o caminho de quem persegue. */
const PONTOS: readonly (readonly [number, number])[] = [
  [0, -10], [0, 150], [-1.2, 163], [-6, 170], [-16, 170], [-28, 180], [-42, 163], [-53, 177], [-56, 188], [-56, 198], [-62, 210], [-57, 224],
  [-52, 233.6], [-40, 234], [15, 234], [22.4, 236.6], [24, 246], [26.4, 262], [24, 277],
];

export class Trilho {
  readonly #marcos: number[] = [0];
  readonly fim: number;

  constructor() {
    for (let i = 1; i < PONTOS.length; i++) {
      const [a, b] = [PONTOS[i - 1]!, PONTOS[i]!];
      this.#marcos.push(this.#marcos[i - 1]! + Math.hypot(b[0] - a[0], b[1] - a[1]));
    }
    this.fim = this.#marcos.at(-1)!;
  }

  ponto(s: number): [x: number, z: number] {
    let i = 1;
    while (i < PONTOS.length - 1 && this.#marcos[i]! < s) i++;
    const [a, b] = [PONTOS[i - 1]!, PONTOS[i]!];
    const t = Math.min(1, Math.max(0, (s - this.#marcos[i - 1]!) / (this.#marcos[i]! - this.#marcos[i - 1]!)));
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  }

  /** Para onde o caminho vai, em radianos: 0 é +Z. */
  rumo(s: number): number {
    const [a, b] = [this.ponto(s - 1.2), this.ponto(s + 4.5)];
    return Math.atan2(b[0] - a[0], b[1] - a[1]);
  }

  /** Quanto do caminho já foi andado, procurando só perto de `perto`. */
  onde(x: number, z: number, perto: number, alcance = 14): number {
    let [melhor, menor] = [perto, Infinity];
    for (let s = Math.max(0, perto - alcance); s <= Math.min(this.fim, perto + alcance); s += 0.5) {
      const [px, pz] = this.ponto(s);
      const d = Math.hypot(x - px, z - pz) + Math.abs(s - perto) * 0.02;
      if (d < menor) [melhor, menor] = [s, d];
    }
    return melhor;
  }
}

/** Peça do cenário no chão. `peca` é o nome no kit; sem sólido quando não atrapalha. */
export interface Lugar {
  sala: IdSala;
  peca: string;
  x: number;
  z: number;
  y?: number;
  giro?: number;
  escala?: number;
  tinta?: string;
}

export interface Laser {
  /** Atravessa a sala toda neste X, na altura do joelho. */
  x: number;
  z0: number;
  z1: number;
  periodo: number;
  fase: number;
}

export interface Grade {
  x: number;
  z: number;
  /** Meia largura do vão. */
  hz: number;
  periodo: number;
  fase: number;
}

/** Coisa que vai e volta entre dois pontos. */
export interface Vaivem {
  peca: 'painel' | 'nave' | 'carrinho' | 'camera_trilho';
  sala: IdSala;
  de: readonly [number, number];
  ate: readonly [number, number];
  hx: number;
  hz: number;
  topo: number;
  base: number;
  /** Segundos de ida e volta. */
  periodo: number;
  fase: number;
}

export type PapelNoEstudio = 'perseguidor' | 'pega' | 'figurante';

export interface Alguem {
  papel: PapelNoEstudio;
  modelo: 'seguranca' | 'tecnico' | 'cozinheiro' | 'cavaleiro' | 'astronauta';
  sala: IdSala;
  x: number;
  z: number;
  rumo: number;
  /** Animação de quem só faz figura. */
  faz?: string;
}

export interface Barril {
  z: number;
  fase: number;
}

export interface Mapa {
  lugares: Lugar[];
  solidos: Solido[];
  gente: Alguem[];
  lasers: Laser[];
  grades: Grade[];
  vaivens: Vaivem[];
  barris: Barril[];
  estrelas: { x: number; y: number; z: number }[];
}

export const BARRIL = { de: 32, ate: -22, rapidez: 5.2, periodo: 13, raio: 0.46 } as const;
/** Colunas do castelo e meia largura das paredes que seguram as grades. */
const COLUNAS = [-40, -33, -19, -12, -5, 12, 19, 30];
/** Colunas da fileira de arcos que corta o ateliê ao meio. */
export const ARCADA = [11.4, 17.4, 23.4, 29.4, 35.4, 41.4] as const;
const COSTAS = Math.PI;

/** Giro de quem está em (x, z) e olha para o alvo. */
const mirando = (x: number, z: number, alvoX: number, alvoZ: number) => Math.atan2(alvoX - x, alvoZ - z);

export function sortearMapa(semente: number): Mapa {
  const s = new Sorteio(semente * 17 + 11);
  const m: Mapa = { lugares: [], solidos: [], gente: [], lasers: [], grades: [], vaivens: [], barris: [], estrelas: [] };

  const por = (sala: IdSala, peca: string, x: number, z: number, meia: readonly [number, number, number] | null, giro = 0, mais: Partial<Lugar> = {}) => {
    m.lugares.push({ sala, peca, x, z, giro, ...mais });
    if (!meia) return;
    const y = mais.y ?? 0;
    m.solidos.push({ x, z, hx: meia[0], hz: meia[1], topo: y + meia[2], base: y });
  };

  // ------------------------------------------------ pátio
  for (const lado of [-1, 1]) {
    por('patio', 'pilar', lado * 5.6, 26, [0.95, 0.95, 4]);
    m.solidos.push({ x: lado * 6.9, z: 26, hx: 0.6, hz: 0.4, topo: 4 });
  }
  por('patio', 'guarita', 5.75, CANCELA + 0.6, [1.2, 1.4, 3.2]);
  m.solidos.push({ x: 0, z: CANCELA, hx: 5, hz: 0.09, topo: 1.02, base: 0.6 });
  por('patio', 'moto', 4.9, 40.5, [0.45, 1.05, 1.1], 0.2);
  por('patio', 'camera_tripe', -5.6, 41, [0.45, 0.45, 1.7], mirando(-5.6, 41, 0, 50));
  por('patio', 'caixote', 4.75, 51.4, [0.45, 0.45, 0.9]);
  por('patio', 'container', 4.75, 55.4, [1.25, 3.05, 2.25]);
  por('patio', 'van', -5.3, 58, [0.98, 2.45, 1.95], 0, { tinta: '#5c6470' });
  por('patio', 'carro_1', 5.1, 68, [0.92, 2.25, 1.3], 0.12, { tinta: '#9a1fa8' });
  por('patio', 'holofote', -5.8, 66, [0.5, 0.5, 2.4], mirando(-5.8, 66, 0, 72));
  por('patio', 'caixa_grande', -5.2, 80, [0.95, 0.95, 1.8]);
  por('patio', 'caixote', -3.7, 79.6, [0.45, 0.45, 0.9], 0.3);
  por('patio', 'camera_tripe', 5.4, 84, [0.45, 0.45, 1.7], mirando(5.4, 84, 0, 76));
  por('patio', 'carro_0', 5.0, 95, [0.94, 2.4, 1.36], 0, { tinta: '#d8d4c8' });
  por('patio', 'cadeira', -5.6, 91, [0.35, 0.35, 0.95], mirando(-5.6, 91, 0, 88));
  por('patio', 'cadeira', -5.7, 92.6, [0.35, 0.35, 0.95], mirando(-5.7, 92.6, 0, 94));
  // Barreira de obra: três peças fecham o pátio, menos uma ponta que muda de lado.
  const aberta = s.escolher([-1, 1]);
  for (const x of [-3.6, 0, 3.6]) por('patio', 'barreira', x + aberta * -1.2, 112, [1.75, 0.3, 1.0]);
  por('patio', 'caixa_grande', aberta * 5.9, 118, [0.95, 0.95, 1.8], 0.1);
  por('patio', 'van', 5.2, 130, [0.98, 2.45, 1.95], COSTAS, { tinta: '#e4e0d6' });
  por('patio', 'araras', -5.6, 126, [0.34, 0.8, 1.6]);
  por('patio', 'araras', -5.6, 128.2, [0.34, 0.8, 1.6]);
  por('patio', 'container', 5.0, 148, [1.25, 3.05, 2.25], COSTAS);
  por('patio', 'carro_2', 4.6, 162, [0.92, 2.3, 1.2], 0.5, { tinta: '#c8202a' });
  por('patio', 'holofote', -5.7, 156, [0.5, 0.5, 2.4], mirando(-5.7, 156, 0, 148));
  por('patio', 'caixa_grande', 1.5, 180, [0.95, 0.95, 1.8], 0.2);
  por('patio', 'caixa_grande', 3.8, 181, [0.95, 0.95, 1.8], -0.1);
  m.vaivens.push({ peca: 'painel', sala: 'patio', de: [-4.4, 101], ate: [4.4, 101], hx: 1.7, hz: 0.12, topo: 2.6, base: 0, periodo: 9, fase: s.valor() * 9 });
  m.vaivens.push({ peca: 'painel', sala: 'patio', de: [4.4, 138], ate: [-4.4, 138], hx: 1.7, hz: 0.12, topo: 2.6, base: 0, periodo: 8, fase: s.valor() * 8 });
  const guardas: [number, number][] = [[s.entre(-1.6, 1.2), 47], [s.entre(-2.4, -1), 73], [s.entre(1, 2.4), 75], [s.entre(-1.5, 1.5), 124]];
  for (const [x, z] of guardas) m.gente.push({ papel: 'pega', modelo: 'seguranca', sala: 'patio', x, z, rumo: COSTAS });
  for (const x of [2.4, 3.2]) m.gente.push({ papel: 'perseguidor', modelo: 'seguranca', sala: 'patio', x, z: 36.5 + x * 0.4, rumo: COSTAS });
  m.gente.push(
    { papel: 'figurante', modelo: 'tecnico', sala: 'patio', x: -5.5, z: 42.3, rumo: COSTAS + 0.4, faz: 'parado' },
    { papel: 'figurante', modelo: 'astronauta', sala: 'patio', x: -5.0, z: 86.5, rumo: 2, faz: 'olhar_em_volta' },
    { papel: 'figurante', modelo: 'tecnico', sala: 'patio', x: 5.6, z: 86, rumo: -2, faz: 'cantar' },
    { papel: 'figurante', modelo: 'cavaleiro', sala: 'patio', x: 5.4, z: 119, rumo: -2.4, faz: 'olhar_em_volta' },
    { papel: 'figurante', modelo: 'tecnico', sala: 'patio', x: -5.4, z: 154, rumo: 2.6, faz: 'olhar_em_volta' },
  );
  m.estrelas.push({ x: 0, y: 2.75, z: CANCELA + 0.4 }, { x: 4.75, y: 3.6, z: 55.6 });

  // ------------------------------------------------ espaço
  por('espaco', 'caixa_grande', -9.6, 163.5, [0.95, 0.95, 1.8]);
  por('espaco', 'caixa_grande', -9.7, 161.4, [0.95, 0.95, 1.8], 0.15);
  por('espaco', 'cadeira', -13, 162.4, [0.35, 0.35, 0.95], mirando(-13, 162.4, -24, 166));
  por('espaco', 'cadeira', -14.4, 161.6, [0.35, 0.35, 0.95], mirando(-14.4, 161.6, -24, 166));
  por('espaco', 'camera_tripe', -16.4, 164.4, [0.45, 0.45, 1.7], mirando(-16.4, 164.4, -26, 170));
  por('espaco', 'holofote', -11, 178, [0.5, 0.5, 2.4], mirando(-11, 178, -26, 172));
  por('espaco', 'holofote', -59, 163, [0.5, 0.5, 2.4], mirando(-59, 163, -46, 172));
  por('espaco', 'refletor', -31, 153, [0.5, 0.5, 2.2], 0);
  por('espaco', 'refletor', -50.5, 188.5, [0.5, 0.5, 2.2], 2.5);
  por('espaco', 'rocha', -27, 171.5, [1.7, 1.4, 1.15], 0.4);
  por('espaco', 'rocha', -47.5, 158.5, [2.0, 1.6, 1.15], 2.1, { escala: 1.15 });
  por('espaco', 'rocha', -38, 181, [1.5, 1.3, 1.15], 4);
  por('espaco', 'cratera', -20, 185, null, 0);
  por('espaco', 'cratera', -53, 168, null, 1);
  por('espaco', 'caixote', -60.4, 187, [0.45, 0.45, 0.9]);
  por('espaco', 'caixa_grande', -60, 189.6, [0.95, 0.95, 1.8]);
  for (const [i, x] of [-21, -34.5, -50.4].entries()) {
    m.lasers.push({ x, z0: 150.6, z1: 191.4, periodo: 3.1, fase: i * 1.1 + s.valor() });
    for (const z of [150.9, 191.1]) por('espaco', 'canhao', x, z, [0.35, 0.35, 1.2], z < 170 ? 0 : COSTAS);
  }
  m.vaivens.push({ peca: 'nave', sala: 'espaco', de: [-42, 160], ate: [-42, 178], hx: 2.3, hz: 2.2, topo: 2.1, base: 0.7, periodo: 11, fase: s.valor() * 11 });
  m.gente.push(
    { papel: 'figurante', modelo: 'tecnico', sala: 'espaco', x: -15.6, z: 166, rumo: -1.4, faz: 'cantar' },
    { papel: 'figurante', modelo: 'astronauta', sala: 'espaco', x: -24, z: 163, rumo: 1.2, faz: 'olhar_em_volta' },
    { papel: 'figurante', modelo: 'astronauta', sala: 'espaco', x: -46, z: 184, rumo: 2.2, faz: 'olhar_em_volta' },
    { papel: 'pega', modelo: 'tecnico', sala: 'espaco', x: -29, z: 177 + s.entre(-1, 1), rumo: 1.5 },
    { papel: 'pega', modelo: 'astronauta', sala: 'espaco', x: -46.5, z: 170 + s.entre(-1.5, 1.5), rumo: 1.5 },
  );
  m.estrelas.push({ x: -47.5, y: 3.05, z: 158.5 });

  // ------------------------------------------------ cozinha
  por('cozinha', 'bancada', -71.2, 203, [0.7, 6, 0.95]);
  por('cozinha', 'bancada', -71.2, 217, [0.7, 6, 0.95]);
  por('cozinha', 'fogao', -71.1, 226.5, [0.8, 2.2, 0.98]);
  por('cozinha', 'geladeira', -70.9, 232, [0.9, 1.1, 2.3]);
  por('cozinha', 'prateleira', -46.5, 206, [0.4, 2, 2.6], COSTAS);
  por('cozinha', 'prateleira', -46.5, 213, [0.4, 2, 2.6], COSTAS);
  por('cozinha', 'mesa', -57.5, 204.5, [4.2, 0.65, 0.88]);
  por('cozinha', 'mesa', -62.5, 217, [4.2, 0.65, 0.88]);
  por('cozinha', 'cadeira_cozinha', -52.4, 205, [0.3, 0.3, 0.9], 0.6);
  por('cozinha', 'holofote', -48, 196, [0.5, 0.5, 2.4], mirando(-48, 196, -58, 204));
  por('cozinha', 'camera_tripe', -49.5, 220.6, [0.45, 0.45, 1.7], mirando(-49.5, 220.6, -60, 217));
  por('cozinha', 'caixa_grande', -48.2, 243.8, [0.95, 0.95, 1.8]);
  por('cozinha', 'caixote', -50.1, 244.4, [0.45, 0.45, 0.9], 0.2);
  por('cozinha', 'armario', -55, 245.2, [1.1, 0.5, 2.2], COSTAS);
  por('cozinha', 'armario', -57.4, 245.2, [1.1, 0.5, 2.2], COSTAS);
  por('cozinha', 'armario', -59.8, 245.2, [1.1, 0.5, 2.2], COSTAS);
  // Canto da equipe de filmagem, do outro lado do caminho.
  por('cozinha', 'caixa_grande', -68, 239, [0.95, 0.95, 1.8], 0.1);
  por('cozinha', 'caixa_grande', -65.7, 240.4, [0.95, 0.95, 1.8], -0.2);
  por('cozinha', 'camera_tripe', -64.6, 233.6, [0.45, 0.45, 1.7], mirando(-64.6, 233.6, -60, 222));
  por('cozinha', 'cadeira', -66.4, 234.6, [0.35, 0.35, 0.95], mirando(-66.4, 234.6, -60, 222));
  por('cozinha', 'holofote', -62.4, 236.8, [0.5, 0.5, 2.4], mirando(-62.4, 236.8, -60, 222));
  por('cozinha', 'prateleira', -46.5, 200.5, [0.4, 2, 2.6], COSTAS);
  por('cozinha', 'mesa_longa', -51.6, 214.8, [2.6, 0.55, 0.85]);
  por('cozinha', 'cadeira_cozinha', -62, 205.9, [0.3, 0.3, 0.9], COSTAS);
  m.vaivens.push({ peca: 'carrinho', sala: 'cozinha', de: [-67.5, 210.6], ate: [-50, 210.6], hx: 0.85, hz: 0.5, topo: 1.0, base: 0, periodo: 8.5, fase: s.valor() * 8.5 });
  m.gente.push(
    { papel: 'pega', modelo: 'cozinheiro', sala: 'cozinha', x: -60 + s.entre(-1, 1), z: 213.4, rumo: COSTAS },
    { papel: 'pega', modelo: 'tecnico', sala: 'cozinha', x: -56 + s.entre(-1, 1), z: 227, rumo: COSTAS },
    { papel: 'figurante', modelo: 'cozinheiro', sala: 'cozinha', x: -69.6, z: 203, rumo: -1.57, faz: 'parado' },
    { papel: 'figurante', modelo: 'cozinheiro', sala: 'cozinha', x: -69.5, z: 226, rumo: -1.57, faz: 'olhar_em_volta' },
    { papel: 'figurante', modelo: 'tecnico', sala: 'cozinha', x: -48.7, z: 222, rumo: -2, faz: 'parado' },
  );
  m.estrelas.push({ x: -62.5, y: 3.0, z: 217 });

  // ------------------------------------------------ castelo
  for (const x of COLUNAS) for (const z of [227.5, 240.5]) por('castelo', 'coluna', x, z, [0.55, 0.55, 8]);
  for (const [i, x] of [-26, 4].entries()) {
    for (const z of [228.35, 239.65]) m.solidos.push({ x, z, hx: 0.6, hz: 2.35, topo: 8 });
    por('castelo', 'arco_da_grade', x, 234, null);
    m.grades.push({ x, z: 234, hz: 3.3, periodo: 5.4, fase: s.valor() * 5.4 + i * 2 });
  }
  por('castelo', 'barris', -13.5, 229.6, [1.15, 0.75, 1.2]);
  por('castelo', 'mesa_longa', -6, 238.2, [2.6, 0.55, 0.85]);
  por('castelo', 'bau', 12, 229.4, [0.8, 0.5, 0.8]);
  por('castelo', 'armadura', -33, 229.4, [0.4, 0.4, 2], 0.2);
  por('castelo', 'armadura', 19, 238.8, [0.4, 0.4, 2], COSTAS);
  por('castelo', 'holofote', 32, 228.4, [0.5, 0.5, 2.4], mirando(32, 228.4, 24, 238));
  por('castelo', 'camera_tripe', -43.6, 239.6, [0.45, 0.45, 1.7], mirando(-43.6, 239.6, -30, 234));
  m.barris.push({ z: 232.4, fase: s.valor() * 4 }, { z: 235.8, fase: 6 + s.valor() * 4 });
  m.gente.push(
    { papel: 'pega', modelo: 'cavaleiro', sala: 'castelo', x: -16, z: 234 + s.entre(-1.5, 1.5), rumo: -1.57 },
    { papel: 'pega', modelo: 'cavaleiro', sala: 'castelo', x: 12, z: 234 + s.entre(-1.5, 1.5), rumo: -1.57 },
    { papel: 'figurante', modelo: 'tecnico', sala: 'castelo', x: -42.6, z: 238.6, rumo: 1.9, faz: 'olhar_em_volta' },
    { papel: 'figurante', modelo: 'cavaleiro', sala: 'castelo', x: 30.6, z: 238.4, rumo: -2.2, faz: 'olhar_em_volta' },
  );
  m.estrelas.push({ x: -13.5, y: 3.1, z: 229.6 });

  // ------------------------------------------------ ateliê
  por('atelie', 'cavalete_mona', CAVALETE.x, CAVALETE.z, [1.0, 0.7, 2.4]);
  por('atelie', 'cavalete_esboco', CAVALETE.x - 2.4, CAVALETE.z - 0.1, [0.9, 0.7, 2.4], -0.2);
  for (const x of ARCADA) m.solidos.push({ x, z: 262, hx: 0.55, hz: 0.55, topo: 9 });
  por('atelie', 'helice', 28.9, 279.6, [1.85, 1.85, 0.43], 0, { escala: 0.85 });
  por('atelie', 'mesa_de_tintas', 35.4, 279.6, [1.2, 0.55, 0.85]);
  por('atelie', 'busto', 18.4, 280.6, [0.4, 0.4, 1.7], -0.5);
  por('atelie', 'busto', 11, 262, [0.4, 0.4, 1.7], 1.5);
  por('atelie', 'mesa_longa', 12.4, 270, [0.55, 2.6, 0.85], Math.PI / 2);
  por('atelie', 'holofote', 16, 255, [0.5, 0.5, 2.4], mirando(16, 255, 24, 280));
  por('atelie', 'refletor', 33, 252, [0.5, 0.5, 2.2], -0.6);
  por('atelie', 'camera_tripe', 20.3, 276.9, [0.45, 0.45, 1.7], mirando(20.3, 276.9, 24, 280));
  por('atelie', 'holofote', 18.6, 273, [0.5, 0.5, 2.4], mirando(18.6, 273, 24, 280));
  por('atelie', 'cadeira', 17.2, 270.6, [0.35, 0.35, 0.95], mirando(17.2, 270.6, 24, 280));
  por('atelie', 'caixa_grande', 42.6, 246, [0.95, 0.95, 1.8]);
  m.vaivens.push({ peca: 'camera_trilho', sala: 'atelie', de: [15.5, 256.5], ate: [34, 256.5], hx: 1.0, hz: 0.6, topo: 1.9, base: 0, periodo: 10, fase: s.valor() * 10 });
  m.gente.push(
    { papel: 'pega', modelo: 'seguranca', sala: 'atelie', x: 22 + s.entre(-1, 1), z: 264.5, rumo: COSTAS },
    { papel: 'figurante', modelo: 'tecnico', sala: 'atelie', x: 19.5, z: 275.9, rumo: 0.9, faz: 'parado' },
    { papel: 'figurante', modelo: 'tecnico', sala: 'atelie', x: 16.4, z: 273.4, rumo: 1, faz: 'olhar_em_volta' },
    { papel: 'figurante', modelo: 'tecnico', sala: 'atelie', x: 17.4, z: 254, rumo: 0.4, faz: 'cantar' },
  );
  m.estrelas.push({ x: CHEGADA.x, y: 1.9, z: CHEGADA.z + 0.6 });

  m.solidos.push(...paredes());
  return m;
}

/** Espessura das paredes entre os cenários. */
const PAREDE = 0.6;

export interface Trecho {
  /** A parede corta em X ou em Z, em `em`, e vai de `de` a `ate` no outro eixo. */
  eixo: 'x' | 'z';
  em: number;
  /** Para que lado fica a sala. */
  dentro: 1 | -1;
  de: number;
  ate: number;
  /** Por cima de uma porta: só existe acima do vão. */
  verga: boolean;
}

/** As quatro paredes de uma sala, partidas nas portas. */
export function trechos(sala: Sala): Trecho[] {
  const saida: Trecho[] = [];
  const lado = (eixo: 'x' | 'z', em: number, dentro: 1 | -1, a: number, b: number) => {
    let de = a;
    const vaos = PORTAS.filter(p => p.eixo === eixo && Math.abs(p[eixo] - em) < 0.1).map(p => ({ meio: eixo === 'x' ? p.z : p.x, vao: p.vao }));
    for (const { meio, vao } of vaos.filter(v => v.meio > a && v.meio < b).sort((p, q) => p.meio - q.meio)) {
      saida.push({ eixo, em, dentro, de, ate: meio - vao / 2, verga: false }, { eixo, em, dentro, de: meio - vao / 2, ate: meio + vao / 2, verga: true });
      de = meio + vao / 2;
    }
    saida.push({ eixo, em, dentro, de, ate: b, verga: false });
  };
  lado('x', sala.x0, 1, sala.z0, sala.z1);
  lado('x', sala.x1, -1, sala.z0, sala.z1);
  lado('z', sala.z0, 1, sala.x0, sala.x1);
  lado('z', sala.z1, -1, sala.x0, sala.x1);
  return saida;
}

function paredes(): Solido[] {
  return Object.values(SALAS).flatMap(trechos).filter(t => !t.verga).map(({ eixo, em, de, ate }) => {
    const [meio, metade] = [(de + ate) / 2, (ate - de) / 2];
    return eixo === 'x' ? { x: em, z: meio, hx: PAREDE / 2, hz: metade, topo: 12 } : { x: meio, z: em, hx: metade, hz: PAREDE / 2, topo: 12 };
  });
}

export function salaEm(x: number, z: number, antes: IdSala): IdSala {
  const dentro = (s: Sala) => x > s.x0 && x < s.x1 && z > s.z0 && z < s.z1;
  if (dentro(SALAS[antes])) return antes;
  return Object.values(SALAS).find(dentro)?.id ?? antes;
}
