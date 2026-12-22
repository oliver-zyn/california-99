import { Sorteio } from '../../motor/sorteio';
import type { IdModelo } from './gente';
import type { Solido } from './mundo';

/** A calçada corre em +Z. Lojas à direita da tela (X negativo), rua à esquerda (X positivo). */
export const PAREDE = -2.6;
export const MEIO_FIO = 2.7;
/** Até onde o corredor vai para cada lado. */
export const LADO_DIREITO = -2.2;
export const LADO_ESQUERDO = 2.35;
export const QUARTEIRAO = 80;
export const RUA = 14;
export const QUARTEIROES = 4;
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
  | 'mural'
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
  mural: [0.86, 0.2, 1.6],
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

export type PapelNaRua = 'passante' | 'parado' | 'corredor' | 'fila' | 'fileira' | 'fotografo' | 'agente' | 'perseguidor' | 'rainha' | 'rosquinha' | 'astronauta';

export interface Gente {
  papel: PapelNaRua;
  x: number;
  z: number;
  /** 1 anda para +Z, -1 vem de frente. */
  sentido: 1 | -1;
  rapidez: number;
  /** Quem precisa ser uma pessoa certa, e não sorteada. */
  modelo?: IdModelo;
}

/** Trecho sem perigo em que a câmera sai das costas do jogador. */
export interface Trecho {
  tomada: 'frente' | 'chao' | 'lado' | 'final';
  de: number;
  ate: number;
}

export interface Mapa {
  lugares: Lugar[];
  solidos: Solido[];
  gente: Gente[];
  estrelas: { x: number; y: number; z: number }[];
  /** Ônibus e carros parados no meio-fio. */
  parados: { tipo: 'onibus' | 'caminhao' | 'carro' | 'van'; z: number; sorte: number }[];
}

export const inicioDoQuarteirao = (i: number) => i * VAO;

/** Pontos marcantes, em Z. O resto da rua é sorteado em volta deles. */
export const MARCOS = {
  rainha: 38,
  agentes: VAO + 34,
  agentes2: VAO + 62,
  onibus: VAO * 2 + 13,
  caminhao: VAO * 2 + 33,
  banca: VAO * 2 + 50,
  andaime: VAO * 2 + 67,
  tapete: VAO * 3 + 13,
  rosquinha: VAO * 3 + 30,
  agentes3: VAO * 3 + 44,
  letreiro: FIM,
} as const;

export const TRECHOS: readonly Trecho[] = [
  { tomada: 'frente', de: 53, ate: 67 },
  { tomada: 'lado', de: VAO + 5, ate: VAO + 17 },
  { tomada: 'chao', de: VAO * 2 + 23, ate: VAO * 2 + 38 },
  { tomada: 'final', de: FIM - 8, ate: FIM + 4 },
];
/** Metros sem perigo parado que sobram depois de um trecho, para o jogador ver o que vem quando a câmera volta. */
export const DEPOIS_DO_TRECHO = 6;

/** Trecho comprido em que a câmera cola nas costas, à esquerda dele. Do lado das lojas, que ele tapa, não há nada. */
export const COLADO: readonly [de: number, ate: number] = [6, 30];
export const colado = (z: number, folga = 0) => z > COLADO[0] - folga && z < COLADO[1] + folga;

/** Marquises de cinema, em Z, e o desenho de cada uma. */
export const MARQUISES: readonly (readonly [z: number, desenho: 0 | 1 | 2])[] = [
  [68, 1], [MARCOS.agentes + 15, 0], [MARCOS.banca + 4, 1], [FIM - 1.5, 2],
];

/** Meio comprimento do tapete vermelho, em Z. */
export const TAPETE = 4;
/** Até onde os pedestres se afastam do meio. */
export const FAIXA = 1.75;

/** Lugar de cada agente na roda que se fecha em volta de quem chega. */
const MEIA_RODA = [[-1.7, -0.8], [-0.6, 0.15], [0.6, 0.15], [1.7, -0.8]] as const;
/** Metros entre um e outro na fila do ônibus. */
export const VAO_DA_FILA = 1.25;
/** Meio do andaime, em X: os quatro postes ficam rente às lojas e ao meio-fio. */
export const ANDAIME = 0.05;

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
    [MARCOS.rainha - 7, MARCOS.rainha + 6],
    [MARCOS.agentes - 7, MARCOS.agentes + 7],
    [MARCOS.agentes2 - 4, MARCOS.agentes2 + 4],
    [MARCOS.onibus - 5, MARCOS.onibus + 5],
    [MARCOS.banca - 6, MARCOS.banca + 6],
    [MARCOS.andaime - 6, MARCOS.andaime + 6],
    [MARCOS.tapete - TAPETE - 5, MARCOS.tapete + TAPETE + 5],
    [MARCOS.rosquinha - 5, MARCOS.rosquinha + 5],
    [MARCOS.agentes3 - 5, MARCOS.agentes3 + 6],
    [FIM - 17, FIM + 20],
  ];
  const nas = (lista: readonly (readonly [number, number])[], z: number, folga: number) => lista.some(([a, b]) => z > a - folga && z < b + folga);
  const reservado = (z: number, folga = 0) => nas(reservas, z, folga);
  const abertos = TRECHOS.map(({ de, ate }) => [de - 2, ate + DEPOIS_DO_TRECHO] as const);
  /** Onde a câmera pode estar na frente dele: nada no caminho. */
  const filmado = (z: number) => nas(abertos, z, 1);

  let ultima: Peca | null = null;
  const sortear = (opcoes: readonly Peca[]): Peca => {
    let peca = s.escolher(opcoes);
    for (let i = 0; peca === ultima && i < 6; i++) peca = s.escolher(opcoes);
    ultima = peca;
    return peca;
  };

  for (let q = 0; q < QUARTEIROES; q++) {
    const z0 = inicioDoQuarteirao(q);
    // Do lado da rua: palmeiras e postes a passos certos, o resto entre eles, tudo encostado no meio-fio.
    for (let k = 0; k * 7 + 5 < QUARTEIRAO; k++) {
      const z = z0 + 5 + k * 7;
      if (k % 3 === 0) por('palmeira', 2.32, z);
      else if (k % 6 === 4) por('poste', 2.42, z);
      else {
        por('parquimetro', 2.48, z);
        por('placa', 2.42, z + 1.3);
      }
      const meio = z + 3.5;
      if (reservado(meio) || meio > z0 + QUARTEIRAO - 6) continue;
      const peca = sortear(['banco', 'jornais', 'lixeira', 'correio', 'mural', 'banco', 'hidrante', 'cavalete', 'mural']);
      if (filmado(meio) || colado(meio, 4)) por(peca === 'cavalete' || peca === 'mural' ? 'jornais' : peca, 2.25, meio);
      else por(peca, peca === 'cavalete' ? s.entre(0.9, 1.8) : peca === 'mural' ? 1.95 : peca === 'banco' ? 2.15 : 2.25, meio + s.entre(-0.8, 0.8));
    }
    // Do lado das lojas: expositores que apertam a passagem.
    for (let z = z0 + 11; z < z0 + QUARTEIRAO - 7; z += s.entre(8, 12.5)) {
      if (reservado(z, 1) || filmado(z) || colado(z, 1)) continue;
      const peca = sortear(['postais', 'araras', 'cavalete', 'postais', 'floreira', 'caixote', 'araras']);
      por(peca, peca === 'cavalete' ? s.entre(-1.7, -1.1) : peca === 'floreira' ? -2.0 : -2.15, z);
    }

    // Gente andando nos dois sentidos, por faixas.
    const cheio = 10 + q * 2;
    for (let i = 0; i < cheio; i++) {
      const z = z0 + 14 + ((i + s.entre(0.1, 0.9)) / cheio) * (QUARTEIRAO - 18);
      if (q === 0 && z < 24) continue;
      if (reservado(z, 1) || filmado(z)) continue;
      const sentido = s.chance(0.62) ? -1 : 1;
      mapa.gente.push({ papel: 'passante', x: s.entre(colado(z, 4) ? 1 : -FAIXA, FAIXA), z, sentido, rapidez: s.entre(1.05, 1.75) });
    }
    if (q === 1 || q === 3) mapa.gente.push({ papel: 'corredor', x: s.entre(-0.6, 1.2), z: z0 + QUARTEIRAO - 6, sentido: -1, rapidez: s.entre(3.2, 3.9) });
    // Quem para na vitrine.
    for (let i = 0; i < 6; i++) {
      const z = z0 + s.entre(6, QUARTEIRAO - 5);
      const cabe = !reservado(z, 1) && !colado(z, 1) && !mapa.solidos.some(o => o.x < -1 && Math.abs(o.z - z) < o.hz + 0.6);
      if (cabe) mapa.gente.push({ papel: 'parado', x: s.entre(-2.25, -2.1), z, sentido: s.chance(0.5) ? 1 : -1, rapidez: 0 });
    }
  }

  // 1: a rainha de fantasia dança no meio do caminho.
  mapa.gente.push({ papel: 'rainha', x: 0, z: MARCOS.rainha, sentido: -1, rapidez: 1.7 });
  por('mural', 2.1, MARCOS.rainha - 4);
  mapa.estrelas.push({ x: s.entre(-0.8, 1.2), y: 2.5, z: MARCOS.rainha + 9 });

  // 2: quatro agentes fecham a calçada em meia roda, depois da placa amarela; mais adiante, um par.
  for (const [x, dz] of MEIA_RODA) mapa.gente.push({ papel: 'agente', x, z: MARCOS.agentes + dz, sentido: -1, rapidez: 2.1 });
  por('cavalete', 0.95, MARCOS.agentes - 6.5);
  mapa.lugares.at(-1)!.sorte = 0.2;
  mapa.estrelas.push({ x: 0.1, y: 2.75, z: MARCOS.agentes + 0.8 });
  mapa.gente.push({ papel: 'parado', x: -2.05, z: MARCOS.agentes + 10.5, sentido: 1, rapidez: 0, modelo: 'moca_mochila' });
  for (const x of [-1.05, 1.0]) mapa.gente.push({ papel: 'agente', x, z: MARCOS.agentes2, sentido: -1, rapidez: 2.3 });

  // 3: fila que atravessa a calçada para subir no ônibus; caminhão; banca com estrela em cima; andaime.
  mapa.parados.push({ tipo: 'onibus', z: MARCOS.onibus + 2.5, sorte: s.valor() }, { tipo: 'caminhao', z: MARCOS.caminhao, sorte: s.valor() });
  for (let i = 0; i < 5; i++) {
    mapa.gente.push({ papel: 'fila', x: -2.3 + i * VAO_DA_FILA, z: MARCOS.onibus + s.entre(-0.12, 0.12), sentido: 1, rapidez: 0.85 });
  }
  mapa.gente.push({ papel: 'parado', x: 2.2, z: MARCOS.caminhao + 0.8, sentido: 1, rapidez: 0, modelo: 'moca_vestido' });
  por('banca', 1.6, MARCOS.banca);
  por('caixote', 1.5, MARCOS.banca - 2.25);
  mapa.estrelas.push({ x: 1.6, y: 3.75, z: MARCOS.banca });
  const { tapete, andaime } = MARCOS;
  for (const z of [andaime - 3, andaime + 3]) for (const x of [ANDAIME - 2.5, ANDAIME + 2.5]) por('andaime', x, z);
  mapa.solidos.push({ x: ANDAIME, z: andaime, hx: 2.6, hz: 3.1, base: 2.55, topo: 2.7 });
  por('escada', -0.35, andaime - 1);
  por('caixote', -2.0, andaime + 1.6);
  por('caixote', 1.9, andaime - 0.4);

  // 4: estreia com tapete vermelho, cordões e fotógrafos; rosquinha gigante, mais agentes e o letreiro.
  for (const lado of [-1, 1]) {
    const z = tapete + lado * TAPETE;
    por('cordao', -1.0, z);
    // O segundo cordão fecha a passagem: é pular.
    if (lado > 0) por('cordao', 1.6, z + 0.02);
    for (const x of lado < 0 ? [-2.0, -1.1] : [-2.0, -1.1, 1.2, 2.1]) {
      mapa.gente.push({ papel: 'fotografo', x, z: z + lado * 0.8, sentido: -lado as 1 | -1, rapidez: 0 });
    }
  }
  mapa.gente.push({ papel: 'astronauta', x: -0.6, z: tapete, sentido: 1, rapidez: 1 });
  mapa.estrelas.push({ x: 0, y: 2.4, z: tapete + TAPETE });
  mapa.gente.push({ papel: 'rosquinha', x: 0.3, z: MARCOS.rosquinha, sentido: -1, rapidez: 1.2 });
  mapa.estrelas.push({ x: 0.3, y: 4.1, z: MARCOS.rosquinha + 3.4 });
  for (const [x, dz] of MEIA_RODA) mapa.gente.push({ papel: 'agente', x, z: MARCOS.agentes3 + dz, sentido: -1, rapidez: 2.4 });
  for (const x of [-1.4, 1.4]) {
    mapa.gente.push({ papel: 'perseguidor', x, z: MARCOS.rosquinha - 7 + Math.abs(x), sentido: 1, rapidez: 6.1 });
  }
  // As mulheres de preto, iguais, diante da vitrine e debaixo da última marquise.
  for (let i = 0; i < 11; i++) mapa.gente.push({ papel: 'fileira', x: -2.2, z: FIM - 11 + i * 0.95, sentido: 1, rapidez: 0, modelo: 'moca_vestido' });
  mapa.estrelas.push({ x: 0, y: 2.7, z: FIM });

  // Carros parados fecham o meio-fio, menos na frente dos cruzamentos.
  for (let q = 0; q < QUARTEIROES; q++) {
    const z0 = inicioDoQuarteirao(q);
    for (let z = z0 + 6; z < z0 + QUARTEIRAO - 5; z += s.entre(5.6, 7.2)) {
      if (mapa.parados.some(p => (p.tipo === 'onibus' || p.tipo === 'caminhao') && Math.abs(p.z - z) < 8.4)) continue;
      mapa.parados.push({ tipo: s.chance(0.25) ? 'van' : 'carro', z, sorte: s.valor() });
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
