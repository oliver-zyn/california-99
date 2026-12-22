import { Sorteio } from '../../motor/sorteio';
import type { IdModelo } from '../calcada/gente';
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
  patio: { id: 'patio', x0: -5, x1: 5, z0: -16, z1: 120, alto: 12 },
  espaco: { id: 'espaco', x0: -33, x1: -5, z0: 92, z1: 118, alto: 8 },
  cozinha: { id: 'cozinha', x0: -36, x1: -20, z0: 118, z1: 150.5, alto: 7 },
  castelo: { id: 'castelo', x0: -20, x1: 44, z0: 141, z1: 152, alto: 8 },
  atelie: { id: 'atelie', x0: 29, x1: 47, z0: 152, z1: 178, alto: 9 },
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
  { x: -5, z: 106, eixo: 'x', vao: 4.2, de: 'patio', para: 'espaco' },
  { x: -28, z: 118, eixo: 'z', vao: 4.2, de: 'espaco', para: 'cozinha' },
  { x: -20, z: 146.5, eixo: 'x', vao: 4.2, de: 'cozinha', para: 'castelo' },
  { x: 34, z: 152, eixo: 'z', vao: 4.6, de: 'castelo', para: 'atelie' },
];

/** Parede de cenário no meio de uma sala: pintada de um lado, sarrafo do outro. */
export interface Tapadeira {
  sala: IdSala;
  eixo: 'x' | 'z';
  em: number;
  de: number;
  ate: number;
  alto: number;
  /** Lado pintado. */
  frente: 1 | -1;
}

export const TAPADEIRAS: readonly Tapadeira[] = [
  { sala: 'espaco', eixo: 'z', em: 107.8, de: -24.4, ate: -13.4, alto: 5.6, frente: -1 },
  { sala: 'cozinha', eixo: 'z', em: 136.2, de: -35.7, ate: -25.2, alto: 5.2, frente: -1 },
  { sala: 'cozinha', eixo: 'x', em: -34.6, de: 118.3, ate: 136.2, alto: 5.2, frente: 1 },
];

export const CANCELA = 31;
export const CAVALETE = { x: 37.7, z: 173.2 } as const;
export const CHEGADA = { x: 36, z: 169.3, raio: 2.2 } as const;

/** Linha que liga a entrada ao cavalete: dela saem o rumo da câmera e o caminho de quem persegue. */
const PONTOS: readonly (readonly [number, number])[] = [
  [0, -14], [0, 90], [-0.8, 101], [-5, 106], [-10.5, 105.2], [-16, 99.6], [-23, 97], [-28.4, 101], [-27.4, 109], [-28, 118], [-28.2, 127.4],
  [-25.2, 133], [-23.2, 137.4], [-26, 142], [-24.4, 146.2], [-20, 146.5], [27, 146.5], [32.4, 148.8], [34, 152], [34.6, 160], [36, 169.3],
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
  modelo: Exclude<IdModelo, 'rainha' | 'rosquinha'> | 'mestre';
  sala: IdSala;
  x: number;
  z: number;
  rumo: number;
  /** Clipe ou pose de quem só faz figura. */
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

export const BARRIL = { de: 30, ate: -9, rapidez: 5.2, periodo: 11, raio: 0.46 } as const;
/** Pares de colunas do castelo, junto das paredes. */
export const COLUNAS = [-17, -11, 1.5, 7, 11.5, 22, 29, 40] as const;
export const GRADES = [-4, 16] as const;
/** Fileira de arcos no fundo do ateliê: centro de cada vão. */
export const ARCADA = { z: 175.2, vaos: [31.25, 35.75, 40.25, 44.75], escala: 0.75 } as const;
const COSTAS = Math.PI;

/** Giro de quem está em (x, z) e olha para o alvo. */
const mirando = (x: number, z: number, alvoX: number, alvoZ: number) => Math.atan2(alvoX - x, alvoZ - z);

const MEIAS = {
  caixa_grande: [0.95, 0.95, 1.8], caixote: [0.45, 0.45, 0.9], camera_tripe: [0.42, 0.42, 1.7], holofote: [0.46, 0.46, 2.4], refletor: [0.42, 0.42, 2.2],
  refletor_grande: [0.5, 0.5, 3], cadeira: [0.35, 0.35, 0.95], bandeira: [0.42, 0.42, 2.4], escada: [0.4, 0.55, 2.3], armadura: [0.4, 0.4, 2],
} as const;

export function sortearMapa(semente: number): Mapa {
  const s = new Sorteio(semente * 17 + 11);
  const m: Mapa = { lugares: [], solidos: [], gente: [], lasers: [], grades: [], vaivens: [], barris: [], estrelas: [] };

  const por = (sala: IdSala, peca: string, x: number, z: number, meia: readonly [number, number, number] | null, giro = 0, mais: Partial<Lugar> = {}) => {
    m.lugares.push({ sala, peca, x, z, giro, ...mais });
    if (!meia) return;
    const y = mais.y ?? 0;
    m.solidos.push({ x, z, hx: meia[0], hz: meia[1], topo: y + meia[2], base: y });
  };
  /** Equipamento de tamanho conhecido, virado para um ponto. */
  const equipar = (sala: IdSala, peca: keyof typeof MEIAS, x: number, z: number, alvoX: number, alvoZ: number, mais: Partial<Lugar> = {}) => {
    const k = mais.escala ?? 1;
    const [a, b, c] = MEIAS[peca];
    por(sala, peca, x, z, [a * k, b * k, c * k], mirando(x, z, alvoX, alvoZ), mais);
  };
  const figurar = (sala: IdSala, modelo: Alguem['modelo'], x: number, z: number, alvoX: number, alvoZ: number, faz: string) =>
    m.gente.push({ papel: 'figurante', modelo, sala, x, z, rumo: mirando(x, z, alvoX, alvoZ), faz });
  /** Cadeira de diretor com alguém sentado. */
  const sentar = (sala: IdSala, modelo: Alguem['modelo'], x: number, z: number, alvoX: number, alvoZ: number) => {
    equipar(sala, 'cadeira', x, z, alvoX, alvoZ);
    figurar(sala, modelo, x, z, alvoX, alvoZ, 'sentado');
  };

  // ------------------------------------------------ pátio
  for (const lado of [-1, 1]) por('patio', 'pilar', lado * 4.5, 24, [0.95, 0.95, 4]);
  por('patio', 'van', 3.6, -7.4, [0.98, 2.45, 1.95], -0.08, { tinta: '#d8d4c8' });
  por('patio', 'carro_2', -3.5, -5.6, [0.92, 2.3, 1.2], 0.1, { tinta: '#c8202a' });
  por('patio', 'guarita', 4.75, CANCELA + 2.2, [1.2, 1.4, 3.2]);
  m.solidos.push({ x: 0, z: CANCELA, hx: 5, hz: 0.09, topo: 1.02, base: 0.6 });
  por('patio', 'moto', 3.3, 38.4, [0.45, 1.05, 1.1], 0.5);
  por('patio', 'moto', 4.3, 40.2, [0.45, 1.05, 1.1], 0.35);
  por('patio', 'container', 3.9, 45.4, [1.25, 3.05, 2.25]);
  por('patio', 'carro_1', 3.5, 53, [0.92, 2.25, 1.3], 0.16, { tinta: '#a01cb0' });
  por('patio', 'van', -3.7, 47.6, [0.98, 2.45, 1.95], 0.06, { tinta: '#5a6486' });
  equipar('patio', 'camera_tripe', -3.5, 38.4, 0, 45);
  equipar('patio', 'refletor_grande', -4.1, 42.6, 0, 47);
  equipar('patio', 'refletor_grande', 4.1, 49.6, 0, 46);
  equipar('patio', 'holofote', 4.2, 57.2, 0, 52);
  por('patio', 'caixa_grande', -3.95, 55.8, [0.95, 0.95, 1.8]);
  por('patio', 'caixote', -2.4, 56.3, [0.45, 0.45, 0.9], 0.3);
  // Barreira de obra: duas peças fecham o pátio, menos uma ponta que muda de lado.
  const aberta = s.escolher([-1, 1]);
  for (const x of [-3.25, 0.25]) por('patio', 'barreira', x * aberta, 70, [1.75, 0.3, 1.0]);
  por('patio', 'caixa_grande', aberta * -3.9, 73.5, [0.95, 0.95, 1.8], 0.1);
  por('patio', 'araras', -4.2, 78.4, [0.34, 0.8, 1.6]);
  por('patio', 'araras', -4.2, 80.5, [0.34, 0.8, 1.6]);
  por('patio', 'carro_0', 3.8, 80, [0.94, 2.4, 1.36], 0, { tinta: '#d8d4c8' });
  equipar('patio', 'escada', 4, 75.6, 0, 80);
  equipar('patio', 'camera_tripe', -3.4, 87.6, 1, 95, { escala: 1.15 });
  equipar('patio', 'bandeira', -4.2, 85.4, 0, 90);
  por('patio', 'container', 3.9, 89.4, [1.25, 3.05, 2.25], COSTAS);
  por('patio', 'carro_2', 3.3, 102.6, [0.92, 2.3, 1.2], 0.35, { tinta: '#c8202a' });
  equipar('patio', 'refletor_grande', 4, 97.6, -3, 105);
  equipar('patio', 'holofote', -4.2, 98.6, 0, 94);
  por('patio', 'caixa_grande', 1.6, 113, [0.95, 0.95, 1.8], 0.2);
  por('patio', 'caixa_grande', 3.8, 111, [0.95, 0.95, 1.8], -0.1);
  m.vaivens.push({ peca: 'painel', sala: 'patio', de: [-3.2, 62.5], ate: [3.2, 62.5], hx: 1.7, hz: 0.12, topo: 2.6, base: 0, periodo: 8, fase: s.valor() * 8 });
  m.vaivens.push({ peca: 'painel', sala: 'patio', de: [2.9, 94.4], ate: [-2.9, 94.4], hx: 1.7, hz: 0.12, topo: 2.6, base: 0, periodo: 7.5, fase: s.valor() * 7.5 });
  const guardas: [number, number][] = [[s.entre(-1.4, 0.6), 48.5], [s.entre(-1.6, 1.2), 76.5], [s.entre(0, 1.2), 101]];
  for (const [x, z] of guardas) m.gente.push({ papel: 'pega', modelo: 'seguranca', sala: 'patio', x, z, rumo: COSTAS });
  for (const x of [1.6, 2.4]) m.gente.push({ papel: 'perseguidor', modelo: 'seguranca', sala: 'patio', x, z: 35.6 + x * 0.4, rumo: COSTAS });
  figurar('patio', 'seguranca', 4.2, 42, 0, 38, 'sentido');
  figurar('patio', 'tecnico', -3.2, 37.4, -3.5, 39, 'filma');
  figurar('patio', 'tecnico', -2.9, 51.8, 0, 46, 'cruzado');
  figurar('patio', 'moca_jeans', 2.7, 56.4, -1, 52, 'prancheta');
  figurar('patio', 'astronauta', -3.4, 59.4, 0, 56, 'olhar_em_volta');
  figurar('patio', 'cavaleiro', -3.1, 76.8, 0, 70, 'cruzado');
  figurar('patio', 'moca_vestido', -3.2, 82.2, -1, 78, 'parado');
  figurar('patio', 'tecnico', 2.8, 84.6, 0, 80, 'aponta');
  figurar('patio', 'tecnico', -3.0, 86.4, -3.4, 88, 'filma');
  figurar('patio', 'executivo', -3.1, 91.2, 0, 88, 'cruzado');
  figurar('patio', 'tecnico', 2.7, 98.6, -1, 95, 'cruzado');
  m.estrelas.push({ x: 0, y: 2.6, z: CANCELA + 0.4 }, { x: 3.8, y: 3.4, z: 45.6 });

  // ------------------------------------------------ espaço
  por('espaco', 'caixa_grande', -6.9, 101.6, [0.95, 0.95, 1.8]);
  por('espaco', 'caixote', -8.1, 100.6, [0.45, 0.45, 0.9], 0.3);
  sentar('espaco', 'executivo', -9.8, 108.8, -16, 101);
  sentar('espaco', 'tecnico', -11.3, 109.5, -17, 101);
  figurar('espaco', 'tecnico', -7.4, 107.9, -14, 101, 'cruzado');
  figurar('espaco', 'rapaz', -6.4, 109, -14, 101, 'cruzado');
  equipar('espaco', 'camera_tripe', -13.2, 109.6, -18, 99, { escala: 1.25 });
  figurar('espaco', 'tecnico', -12.6, 110.8, -13.6, 109, 'filma');
  figurar('espaco', 'rapaz', -11.2, 101.1, -15.4, 104.6, 'claquete');
  equipar('espaco', 'refletor_grande', -8.4, 98.4, -18, 99);
  equipar('espaco', 'refletor', -14.4, 94.9, -20, 99);
  equipar('espaco', 'refletor', -25.2, 105.4, -20, 98);
  equipar('espaco', 'refletor', -31.8, 97.2, -25, 98);
  equipar('espaco', 'refletor', -31.7, 113.8, -28, 106);
  equipar('espaco', 'bandeira', -17.6, 105.6, -22, 97);
  por('espaco', 'rocha', -19, 93.8, [1.7, 1.2, 1.15], 0.4);
  por('espaco', 'rocha', -31.2, 103.6, [1.1, 1.3, 1.0], 2.1, { escala: 0.8 });
  por('espaco', 'cratera', -23.8, 101.6, null, 1);
  por('espaco', 'caixa_grande', -23.2, 116.4, [0.95, 0.95, 1.8], 0.1);
  por('espaco', 'caixa_grande', -23.4, 114.3, [0.95, 0.95, 1.8], -0.1);
  por('espaco', 'caixote', -25, 116.8, [0.45, 0.45, 0.9], 0.2);
  for (const [i, x] of [-13.8, -20.2, -26].entries()) {
    const z1 = 107.4;
    m.lasers.push({ x, z0: 92.5, z1, periodo: 3.1, fase: i * 1.1 + s.valor() });
    for (const z of [92.8, z1 - 0.3]) por('espaco', 'canhao', x, z, [0.35, 0.35, 1.2], z < 100 ? 0 : COSTAS);
  }
  m.vaivens.push({ peca: 'nave', sala: 'espaco', de: [-30.3, 111.8], ate: [-27, 111.8], hx: 2.2, hz: 1.9, topo: 2.1, base: 0.7, periodo: 9, fase: s.valor() * 9 });
  figurar('espaco', 'astronauta', -21.6, 94.4, -20, 100, 'aponta');
  figurar('espaco', 'moca_jeans', -25.2, 103.8, -22, 98, 'prancheta');
  figurar('espaco', 'tecnico', -32, 100, -26, 100, 'cruzado');
  figurar('espaco', 'moca_mochila', -24.9, 113, -28, 110, 'cruzado');
  m.gente.push(
    { papel: 'pega', modelo: 'tecnico', sala: 'espaco', x: -17.4, z: 100 + s.entre(-1, 1), rumo: 1.5 },
    { papel: 'pega', modelo: 'astronauta', sala: 'espaco', x: -28.6 + s.entre(-0.8, 0.8), z: 104.6, rumo: COSTAS },
  );
  m.estrelas.push({ x: -19, y: 3.0, z: 93.8 });

  // ------------------------------------------------ cozinha
  por('cozinha', 'mesa', -28.8, 126.6, [4.2, 0.65, 0.88]);
  por('cozinha', 'mesa', -30.8, 132.6, [4.2, 0.65, 0.88]);
  por('cozinha', 'fogao', -33.8, 122.8, [0.8, 2.2, 0.98]);
  por('cozinha', 'geladeira', -33.7, 129.6, [0.9, 1.1, 2.3]);
  por('cozinha', 'prateleira', -20.6, 126.2, [0.4, 2, 2.6], COSTAS);
  por('cozinha', 'cadeira_cozinha', -31.4, 124.9, [0.3, 0.3, 0.9], 0.4);
  por('cozinha', 'cadeira_cozinha', -26, 128.4, [0.3, 0.3, 0.9], COSTAS + 0.3);
  equipar('cozinha', 'camera_tripe', -23.9, 122.4, -30, 126, { escala: 1.3 });
  figurar('cozinha', 'tecnico', -23.3, 121.2, -24.4, 123, 'filma');
  equipar('cozinha', 'refletor_grande', -21.6, 120.6, -29, 126);
  equipar('cozinha', 'holofote', -22, 130.6, -30, 130);
  sentar('cozinha', 'moca_vestido', -21.6, 124.6, -29, 127);
  figurar('cozinha', 'tecnico', -24.6, 119.8, -28, 126, 'cruzado');
  figurar('cozinha', 'moca_jeans', -31.3, 119.7, -29, 126, 'prancheta');
  figurar('cozinha', 'cozinheiro', -31.8, 121.6, -34, 122, 'filma');
  figurar('cozinha', 'cozinheiro', -30.6, 134.4, -28, 128, 'aponta');
  figurar('cozinha', 'executivo', -21.3, 129.2, -28, 128, 'cruzado');
  por('cozinha', 'caixa_grande', -21.2, 133.6, [0.95, 0.95, 1.8], 0.1);
  por('cozinha', 'caixote', -22.4, 135, [0.45, 0.45, 0.9], 0.2);
  // Atrás do cenário: quadros de força, coluna de gesso e caixas no caminho do castelo.
  for (const x of [-23.6, -26, -28.4]) por('cozinha', 'armario', x, 149.7, [1.1, 0.5, 2.2], COSTAS);
  por('cozinha', 'coluna', -27.9, 144.6, [0.55, 0.55, 5.9], 0, { escala: 0.62 });
  por('cozinha', 'caixa_grande', -29.2, 140.4, [0.95, 0.95, 1.8], 0.2);
  por('cozinha', 'caixa_grande', -31, 141.8, [0.95, 0.95, 1.8], -0.1);
  equipar('cozinha', 'bandeira', -20.9, 141.4, -26, 143);
  equipar('cozinha', 'escada', -28.6, 138, -25, 142);
  figurar('cozinha', 'moca_mochila', -27.8, 142.6, -23, 139, 'cruzado');
  equipar('cozinha', 'refletor_grande', -27.3, 147.3, -24, 141);
  sentar('cozinha', 'tecnico', -29.4, 146.8, -24, 143);
  figurar('cozinha', 'rapaz', -22.4, 140.2, -25, 144, 'cruzado');
  m.vaivens.push({ peca: 'carrinho', sala: 'cozinha', de: [-31.6, 129.7], ate: [-24, 129.7], hx: 0.85, hz: 0.5, topo: 1.0, base: 0, periodo: 7, fase: s.valor() * 7 });
  m.gente.push({ papel: 'pega', modelo: 'cozinheiro', sala: 'cozinha', x: -25.4 + s.entre(-0.6, 0.6), z: 134.2, rumo: COSTAS });
  m.estrelas.push({ x: -30.8, y: 3.0, z: 132.6 });

  // ------------------------------------------------ castelo
  for (const x of COLUNAS) for (const z of [142.1, 150.9]) por('castelo', 'coluna', x, z, [0.55, 0.55, 8]);
  for (const [i, x] of GRADES.entries()) {
    for (const z of [142.1, 150.9]) m.solidos.push({ x, z, hx: 0.6, hz: 1.1, topo: 8 });
    por('castelo', 'arco_da_grade', x, 146.5, null);
    m.grades.push({ x, z: 146.5, hz: 3.3, periodo: 5.4, fase: s.valor() * 5.4 + i * 2 });
  }
  por('castelo', 'barris', -8.4, 142.7, [1.15, 0.75, 1.2]);
  por('castelo', 'mesa_longa', 4.2, 150, [2.6, 0.55, 0.85]);
  por('castelo', 'bau', 9.4, 142.4, [0.8, 0.5, 0.8]);
  equipar('castelo', 'armadura', -14, 142.2, -14, 146);
  equipar('castelo', 'armadura', 19, 150.6, 19, 146);
  equipar('castelo', 'armadura', 25.6, 142.2, 25, 146);
  equipar('castelo', 'camera_tripe', -13.6, 150, -4, 146.4, { escala: 1.25 });
  figurar('castelo', 'tecnico', -14.6, 150.4, -12.8, 150, 'filma');
  equipar('castelo', 'refletor_grande', -9.6, 150.4, -2, 146);
  figurar('castelo', 'rapaz', -7.6, 149.4, -3, 146, 'claquete');
  equipar('castelo', 'refletor_grande', 13, 142.4, 20, 147);
  figurar('castelo', 'tecnico', 11.8, 143.6, 16, 147, 'cruzado');
  figurar('castelo', 'moca_jeans', 10.6, 149.8, 16, 147, 'prancheta');
  sentar('castelo', 'senhor', 24.2, 150.2, 16, 146);
  figurar('castelo', 'tecnico', 26, 150.4, 18, 146, 'cruzado');
  equipar('castelo', 'camera_tripe', 38.4, 143.2, 32, 148, { escala: 1.2 });
  equipar('castelo', 'refletor_grande', 40.6, 147, 33, 149);
  figurar('castelo', 'tecnico', 39.4, 142.6, 38, 144, 'filma');
  figurar('castelo', 'cavaleiro', 36.6, 144.4, 30, 146, 'cruzado');
  m.barris.push({ z: 145.1, fase: s.valor() * 3 }, { z: 147.9, fase: 5 + s.valor() * 3 });
  m.gente.push(
    { papel: 'pega', modelo: 'cavaleiro', sala: 'castelo', x: 4, z: 146.5 + s.entre(-1.4, 1.4), rumo: -1.57 },
    { papel: 'pega', modelo: 'cavaleiro', sala: 'castelo', x: 25.5, z: 146 + s.entre(-1, 1), rumo: -1.57 },
  );
  m.estrelas.push({ x: -8.4, y: 3.0, z: 142.7 });

  // ------------------------------------------------ ateliê
  por('atelie', 'cavalete_mona', CAVALETE.x, CAVALETE.z, [1.0, 0.7, 2.4], 0.1);
  por('atelie', 'cavalete_esboco', CAVALETE.x - 2.2, CAVALETE.z + 0.25, [0.9, 0.7, 2.4], -0.16);
  por('atelie', 'helice', 41.8, 170.9, [1.95, 1.95, 0.5]);
  figurar('atelie', 'mestre', CAVALETE.x + 0.98, CAVALETE.z - 0.75, CAVALETE.x - 0.6, CAVALETE.z - 2.6, 'prancheta');
  equipar('atelie', 'camera_tripe', 32.6, 166.4, 37, 173, { escala: 1.35 });
  figurar('atelie', 'tecnico', 32, 165.1, 33, 167, 'filma');
  equipar('atelie', 'refletor_grande', 31.6, 168.8, 37, 173);
  figurar('atelie', 'tecnico', 30.6, 162.4, 36, 170, 'cruzado');
  figurar('atelie', 'rapaz', 30.7, 163.9, 36, 170, 'cruzado');
  figurar('atelie', 'executivo', 31, 157.4, 35, 165, 'cruzado');
  sentar('atelie', 'senhor', 39.6, 163.8, 38, 172);
  equipar('atelie', 'refletor_grande', 40.6, 160.6, 37, 170);
  por('atelie', 'mesa_de_tintas', 43.8, 173.7, [1.2, 0.55, 0.85], 0.1);
  por('atelie', 'busto', 33.2, 173.4, [0.4, 0.4, 1.7], -0.5);
  por('atelie', 'busto', 45.8, 160, [0.4, 0.4, 1.7], 1.5);
  equipar('atelie', 'escada', 45, 156.4, 40, 160);
  por('atelie', 'caixa_grande', 30.6, 154.2, [0.95, 0.95, 1.8], 0.1);
  por('atelie', 'caixa_grande', 38.8, 154, [0.95, 0.95, 1.8], -0.1);
  por('atelie', 'caixote', 40.4, 154.6, [0.45, 0.45, 0.9], 0.3);
  equipar('atelie', 'bandeira', 38.4, 158.2, 34, 160);
  m.vaivens.push({ peca: 'camera_trilho', sala: 'atelie', de: [32.6, 160.2], ate: [37.4, 160.2], hx: 1.0, hz: 0.6, topo: 1.9, base: 0, periodo: 9, fase: s.valor() * 9 });
  m.gente.push({ papel: 'pega', modelo: 'seguranca', sala: 'atelie', x: 35.4 + s.entre(-0.8, 0.8), z: 164, rumo: COSTAS });
  m.estrelas.push({ x: CHEGADA.x, y: 1.9, z: CHEGADA.z + 0.4 });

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
  const tapadeiras = TAPADEIRAS.map(({ eixo, em, de, ate, alto }) => {
    const [meio, metade] = [(de + ate) / 2, (ate - de) / 2];
    return eixo === 'x' ? { x: em, z: meio, hx: 0.18, hz: metade, topo: alto } : { x: meio, z: em, hx: metade, hz: 0.18, topo: alto };
  });
  const daSala = Object.values(SALAS).flatMap(trechos).filter(t => !t.verga).map(({ eixo, em, de, ate }) => {
    const [meio, metade] = [(de + ate) / 2, (ate - de) / 2];
    return eixo === 'x' ? { x: em, z: meio, hx: PAREDE / 2, hz: metade, topo: 12 } : { x: meio, z: em, hx: metade, hz: PAREDE / 2, topo: 12 };
  });
  return [...tapadeiras, ...daSala];
}

export function salaEm(x: number, z: number, antes: IdSala): IdSala {
  const dentro = (s: Sala) => x > s.x0 && x < s.x1 && z > s.z0 && z < s.z1;
  if (dentro(SALAS[antes])) return antes;
  return Object.values(SALAS).find(dentro)?.id ?? antes;
}
