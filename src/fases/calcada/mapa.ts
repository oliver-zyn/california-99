import { Sorteio } from '../../motor/sorteio';
import type { Solido } from './mundo';

/** A calçada corre em +Z. Lojas à direita da tela (X negativo), rua à esquerda (X positivo). */
export const PAREDE = -3.7;
export const MEIO_FIO = 3.9;
/** Até onde o corredor vai para cada lado. */
export const LADO_DIREITO = -3.3;
export const LADO_ESQUERDO = 3.6;
export const QUARTEIRAO = 96;
export const RUA = 14;
export const QUARTEIROES = 5;
export const VAO = QUARTEIRAO + RUA;
export const COMECO = 4;
export const FIM = VAO * QUARTEIROES - RUA - 12;
/** Centro de cada cruzamento. */
export const CRUZAMENTOS = Array.from({ length: QUARTEIROES - 1 }, (_, i) => i * VAO + QUARTEIRAO + RUA / 2);

export type Peca =
  | 'banco'
  | 'jornais'
  | 'lixeira'
  | 'correio'
  | 'palmeira'
  | 'poste'
  | 'parquimetro'
  | 'placa'
  | 'cavalete'
  | 'postais'
  | 'araras'
  | 'hidrante'
  | 'floreira'
  | 'banca'
  | 'caixote'
  | 'cordao'
  | 'andaime'
  | 'carrinho'
  | 'escada';

export interface Lugar {
  peca: Peca;
  x: number;
  z: number;
  giro: number;
  /** Número de sorteio de 0 a 1, para cor e desenho. */
  sorte: number;
}

/** Tamanho de cada peça no chão: meia largura em X, meia em Z e altura. Sem giro. */
const MEDIDAS: Record<Peca, readonly [hx: number, hz: number, topo: number]> = {
  banco: [0.34, 0.95, 0.5],
  jornais: [0.26, 0.85, 1.05],
  lixeira: [0.3, 0.3, 1.0],
  correio: [0.32, 0.32, 1.3],
  palmeira: [0.24, 0.24, 9],
  poste: [0.14, 0.14, 7],
  parquimetro: [0.1, 0.1, 1.4],
  placa: [0.08, 0.08, 3],
  cavalete: [0.42, 0.34, 1.12],
  postais: [0.36, 0.3, 1.75],
  araras: [0.34, 0.8, 1.6],
  hidrante: [0.2, 0.2, 0.8],
  floreira: [0.5, 0.5, 0.62],
  banca: [1.1, 1.7, 2.55],
  caixote: [0.45, 0.45, 0.9],
  cordao: [1.55, 0.07, 0.92],
  andaime: [0.06, 0.06, 6],
  carrinho: [0.55, 0.95, 1.1],
  escada: [0.35, 0.55, 1.9],
};

export type PapelNaRua = 'passante' | 'parado' | 'corredor' | 'fila' | 'fotografo' | 'agente' | 'perseguidor' | 'rainha' | 'rosquinha' | 'astronauta';

export interface Gente {
  papel: PapelNaRua;
  x: number;
  z: number;
  /** 1 anda para +Z, -1 vem de frente. */
  sentido: 1 | -1;
  rapidez: number;
}

export interface Mapa {
  lugares: Lugar[];
  solidos: Solido[];
  gente: Gente[];
  estrelas: { x: number; y: number; z: number }[];
  /** Ônibus e carros parados no meio-fio. */
  parados: { tipo: 'onibus' | 'carro' | 'van'; z: number; sorte: number }[];
}

export const inicioDoQuarteirao = (i: number) => i * VAO;

/** Pontos marcantes, em Z. O resto da rua é sorteado em volta deles. */
export const MARCOS = {
  rainha: 50,
  agentes: VAO + 42,
  agentes2: VAO + 78,
  onibus: VAO * 2 + 28,
  banca: VAO * 2 + 62,
  tapete: VAO * 3 + 36,
  andaime: VAO * 3 + 70,
  rosquinha: VAO * 4 + 24,
  agentes3: VAO * 4 + 52,
  letreiro: FIM,
} as const;

/** Meio comprimento do tapete vermelho, em Z. */
export const TAPETE = 5;

export function sortearMapa(semente: number): Mapa {
  const s = new Sorteio(semente * 31 + 7);
  const mapa: Mapa = { lugares: [], solidos: [], gente: [], estrelas: [], parados: [] };

  const por = (peca: Peca, x: number, z: number, deLado = false, solido = true) => {
    const [a, b, topo] = MEDIDAS[peca];
    mapa.lugares.push({ peca, x, z, giro: deLado ? Math.PI / 2 : 0, sorte: s.valor() });
    if (solido) mapa.solidos.push({ x, z, hx: deLado ? b : a, hz: deLado ? a : b, topo });
  };

  /** Trechos reservados para os momentos marcantes: nada sorteado cai ali. */
  const reservas: [number, number][] = [
    [MARCOS.rainha - 7, MARCOS.rainha + 7],
    [MARCOS.agentes - 6, MARCOS.agentes + 8],
    [MARCOS.agentes2 - 4, MARCOS.agentes2 + 4],
    [MARCOS.onibus - 5, MARCOS.onibus + 5],
    [MARCOS.banca - 6, MARCOS.banca + 6],
    [MARCOS.tapete - TAPETE - 5, MARCOS.tapete + TAPETE + 6],
    [MARCOS.andaime - 6, MARCOS.andaime + 8],
    [MARCOS.rosquinha - 5, MARCOS.rosquinha + 6],
    [MARCOS.agentes3 - 5, MARCOS.agentes3 + 7],
    [FIM - 12, FIM + 20],
  ];
  const reservado = (z: number, folga = 0) => reservas.some(([a, b]) => z > a - folga && z < b + folga);

  let ultima: Peca | null = null;
  const sortear = (opcoes: readonly Peca[]): Peca => {
    let peca = s.escolher(opcoes);
    for (let i = 0; peca === ultima && i < 6; i++) peca = s.escolher(opcoes);
    ultima = peca;
    return peca;
  };

  for (let q = 0; q < QUARTEIROES; q++) {
    const z0 = inicioDoQuarteirao(q);
    // Do lado da rua: palmeiras e postes a passos certos, o resto entre eles.
    for (let k = 0; k * 8 + 5 < QUARTEIRAO; k++) {
      const z = z0 + 5 + k * 8;
      if (k % 3 === 0) por('palmeira', 3.15, z);
      else if (k % 6 === 4) por('poste', 3.4, z);
      else {
        por('parquimetro', 3.55, z);
        if (k % 4 === 1) por('placa', 3.45, z + 1.4);
      }
      const meio = z + 4;
      if (reservado(meio) || meio > z0 + QUARTEIRAO - 6) continue;
      const peca = sortear(['banco', 'jornais', 'lixeira', 'correio', 'floreira', 'banco', 'hidrante', 'cavalete']);
      por(peca, peca === 'cavalete' ? s.entre(1.4, 2.4) : peca === 'banco' ? 2.75 : 3.05, meio + s.entre(-1, 1));
    }
    // Do lado das lojas: expositores que apertam a passagem.
    for (let z = z0 + 12; z < z0 + QUARTEIRAO - 8; z += s.entre(9, 15)) {
      if (reservado(z, 1)) continue;
      const peca = sortear(['postais', 'araras', 'cavalete', 'postais', 'floreira', 'caixote']);
      por(peca, peca === 'cavalete' ? s.entre(-2.6, -1.4) : -2.95, z);
    }

    // Gente andando nos dois sentidos, por faixas.
    const cheio = 15 + q * 2;
    for (let i = 0; i < cheio; i++) {
      const z = z0 + 14 + ((i + s.entre(0.1, 0.9)) / cheio) * (QUARTEIRAO - 18);
      if (q === 0 && z < 22) continue;
      if (reservado(z, 1)) continue;
      const sentido = s.chance(0.62) ? -1 : 1;
      mapa.gente.push({ papel: 'passante', x: s.entre(-2.3, 2.5), z, sentido, rapidez: s.entre(1.05, 1.75) });
    }
    if (q > 0) mapa.gente.push({ papel: 'corredor', x: s.entre(-1, 1.6), z: z0 + 70, sentido: -1, rapidez: s.entre(3.4, 4.2) });
    // Quem para na vitrine.
    for (let i = 0; i < 4; i++) {
      const z = z0 + s.entre(8, QUARTEIRAO - 6);
      if (!reservado(z, 1)) mapa.gente.push({ papel: 'parado', x: s.entre(-3.1, -2.75), z, sentido: s.chance(0.5) ? 1 : -1, rapidez: 0 });
    }
  }

  // 1: a rainha de fantasia dança no meio do caminho.
  mapa.gente.push({ papel: 'rainha', x: 0, z: MARCOS.rainha, sentido: -1, rapidez: 1.7 });
  por('cavalete', 2.3, MARCOS.rainha - 5);
  mapa.estrelas.push({ x: s.entre(-0.8, 1.4), y: 2.5, z: MARCOS.rainha + 14 });

  // 2: três agentes fecham a calçada; depois, um par.
  for (const [i, x] of [-1.75, 0.15, 2.05].entries()) {
    mapa.gente.push({ papel: 'agente', x, z: MARCOS.agentes + (i % 2) * 0.5, sentido: -1, rapidez: 2.1 });
  }
  por('cavalete', 3, MARCOS.agentes - 4.5);
  mapa.estrelas.push({ x: 0.2, y: 2.75, z: MARCOS.agentes + 0.8 });
  for (const x of [-1.6, 1.5]) mapa.gente.push({ papel: 'agente', x, z: MARCOS.agentes2, sentido: -1, rapidez: 2.3 });

  // 3: fila que atravessa a calçada para subir no ônibus; banca com estrela em cima.
  mapa.parados.push({ tipo: 'onibus', z: MARCOS.onibus + 2.5, sorte: s.valor() });
  for (let i = 0; i < 6; i++) {
    mapa.gente.push({ papel: 'fila', x: -3.4 + i * 1.32, z: MARCOS.onibus + s.entre(-0.12, 0.12), sentido: 1, rapidez: 0.85 });
  }
  por('banca', 2.2, MARCOS.banca);
  por('caixote', 2.1, MARCOS.banca - 2.25);
  mapa.estrelas.push({ x: 2.2, y: 3.75, z: MARCOS.banca });

  // 4: estreia com tapete vermelho, cordões e fotógrafos; andaime estreita a passagem.
  const { tapete, andaime } = MARCOS;
  for (const lado of [-1, 1]) {
    const z = tapete + lado * TAPETE;
    por('cordao', -2.1, z);
    por('cordao', 2.2, z);
    for (let i = 0; i < 4; i++) {
      const x = i < 2 ? -3.1 + i * 0.95 : 2.25 + (i - 2) * 0.95;
      mapa.gente.push({ papel: 'fotografo', x, z: z + lado * 0.8, sentido: -lado as 1 | -1, rapidez: 0 });
    }
  }
  // O segundo cordão fecha a passagem do meio de um dos lados: é pular.
  por('cordao', 0.05, tapete + TAPETE);
  mapa.gente.push({ papel: 'astronauta', x: -0.6, z: tapete, sentido: 1, rapidez: 1 });
  mapa.estrelas.push({ x: 0, y: 2.4, z: tapete + TAPETE });
  for (const z of [andaime - 3, andaime + 3]) for (const x of [-3.3, 1.7]) por('andaime', x, z);
  mapa.solidos.push({ x: -0.8, z: andaime, hx: 2.6, hz: 3.1, base: 2.55, topo: 2.7 });
  por('escada', -0.4, andaime - 1);
  por('caixote', -2.6, andaime + 1.6);
  por('caixote', 2.6, andaime - 0.4);

  // 5: rosquinha gigante, mais agentes e o letreiro.
  mapa.gente.push({ papel: 'rosquinha', x: 0.4, z: MARCOS.rosquinha, sentido: -1, rapidez: 1.2 });
  mapa.estrelas.push({ x: 0.4, y: 4.1, z: MARCOS.rosquinha + 3.4 });
  for (const [i, x] of [-2.4, -0.8, 0.8, 2.3].entries()) {
    mapa.gente.push({ papel: 'agente', x, z: MARCOS.agentes3 + (i % 2) * 0.6, sentido: -1, rapidez: 2.4 });
  }
  for (const x of [-1.8, -0.2, 1.4]) {
    mapa.gente.push({ papel: 'perseguidor', x, z: MARCOS.rosquinha - 14 + Math.abs(x), sentido: 1, rapidez: 6.1 });
  }
  mapa.estrelas.push({ x: 0, y: 2.9, z: FIM });

  // Carros parados fecham o meio-fio, menos na frente dos cruzamentos.
  for (let q = 0; q < QUARTEIROES; q++) {
    const z0 = inicioDoQuarteirao(q);
    for (let z = z0 + 7; z < z0 + QUARTEIRAO - 6; z += s.entre(6.4, 9.5)) {
      if (mapa.parados.some(p => p.tipo === 'onibus' && Math.abs(p.z - z) < 10)) continue;
      mapa.parados.push({ tipo: s.chance(0.2) ? 'van' : 'carro', z, sorte: s.valor() });
    }
  }
  return mapa;
}

/** Paredes de loja e esquinas, para a câmera e para quem anda. */
export function paredesDaRua(): Solido[] {
  const paredes: Solido[] = [];
  for (let q = 0; q < QUARTEIROES; q++) {
    const z = inicioDoQuarteirao(q) + QUARTEIRAO / 2;
    paredes.push({ x: PAREDE - 5, z, hx: 5, hz: QUARTEIRAO / 2 + (q ? 0 : 10), topo: 12 });
  }
  return paredes;
}
