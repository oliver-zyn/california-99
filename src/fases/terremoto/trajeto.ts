import type { IdPersonagem } from '../../motor/tipos';

/**
 * O caminho da corrida: quatro ruas retas ligadas por três esquinas. Tudo na fase tem dois números:
 * `s`, os metros andados desde o começo, e `u`, os metros para a direita do meio da rua.
 */

/** Do meio da rua até o meio-fio e até a parede dos prédios. */
export const MEIO_FIO = 5.4;
export const PAREDE = 8.8;
export const CALCADA = 0.16;
/** Até onde o jogador vai para cada lado. */
export const MARGEM = PAREDE - 0.75;

export interface Rua {
  quem: IdPersonagem;
  comprimento: number;
  /** Lado da esquina no fim: 1 é direita. A última acaba na fenda. */
  vira: -1 | 0 | 1;
  /** Ruas que cruzam esta, em metros a partir do começo dela. */
  cruzamentos: readonly number[];
}

export const RUAS: readonly Rua[] = [
  { quem: 'milo', comprimento: 150, vira: 1, cruzamentos: [94] },
  { quem: 'ray', comprimento: 140, vira: -1, cruzamentos: [74] },
  { quem: 'buck', comprimento: 114, vira: 1, cruzamentos: [62] },
  { quem: 'dutch', comprimento: 150, vira: 0, cruzamentos: [44] },
];

const ARCO = (Math.PI / 2) * PAREDE;

export interface Trecho {
  rua: Rua;
  /** `s` do começo da reta e do fim dela. A esquina vai de `ate` ao `de` seguinte. */
  de: number;
  ate: number;
  /** Começo da reta no mundo. */
  x: number;
  z: number;
  /** Rumo em radianos: 0 olha para +Z. */
  rumo: number;
}

export const TRECHOS: readonly Trecho[] = (() => {
  const lista: Trecho[] = [];
  let [s, x, z, rumo] = [0, 0, 0, 0];
  for (const rua of RUAS) {
    lista.push({ rua, de: s, ate: s + rua.comprimento, x, z, rumo });
    s += rua.comprimento;
    const novo = rumo - (rua.vira * Math.PI) / 2;
    x += Math.sin(rumo) * (rua.comprimento + PAREDE) + Math.sin(novo) * PAREDE;
    z += Math.cos(rumo) * (rua.comprimento + PAREDE) + Math.cos(novo) * PAREDE;
    s += rua.vira ? ARCO : 0;
    rumo = novo;
  }
  return lista;
})();

/** Onde o asfalto acaba, na beira da fenda. */
export const FENDA = TRECHOS.at(-1)!.ate - 32;

export interface Lugar {
  x: number;
  z: number;
  rumo: number;
}

/** Número da rua em `s`. Na esquina ainda é a rua de onde se vem, até a metade da curva. */
export function ruaEm(s: number): number {
  for (let i = 0; i < TRECHOS.length - 1; i++) if (s < TRECHOS[i]!.ate + ARCO / 2) return i;
  return TRECHOS.length - 1;
}

/** Leva (s, u) para o mundo. */
export function noMundo(s: number, u: number, alvo: Lugar = { x: 0, z: 0, rumo: 0 }): Lugar {
  let t = TRECHOS[0]!;
  for (const outro of TRECHOS) if (s >= outro.de) t = outro;
  const { sin, cos } = Math;
  if (s <= t.ate || !t.rua.vira) {
    const d = s - t.de;
    alvo.rumo = t.rumo;
    alvo.x = t.x + sin(t.rumo) * d - cos(t.rumo) * u;
    alvo.z = t.z + cos(t.rumo) * d + sin(t.rumo) * u;
    return alvo;
  }
  // Esquina: um quarto de volta em torno da quina de dentro.
  const lado = t.rua.vira;
  const a = (s - t.ate) / PAREDE;
  const d = t.rua.comprimento;
  const cx = t.x + sin(t.rumo) * d - cos(t.rumo) * lado * PAREDE;
  const cz = t.z + cos(t.rumo) * d + sin(t.rumo) * lado * PAREDE;
  const rumo = t.rumo - lado * a;
  const raio = PAREDE - u * lado;
  alvo.rumo = rumo;
  alvo.x = cx + cos(rumo) * lado * raio;
  alvo.z = cz - sin(rumo) * lado * raio;
  return alvo;
}

/** A rua `i` como uma reta sem fim: `d` negativo é o pedaço que fica para trás da esquina. */
export function naReta(i: number, d: number, u: number, alvo: Lugar = { x: 0, z: 0, rumo: 0 }): Lugar {
  const t = TRECHOS[i]!;
  alvo.rumo = t.rumo;
  alvo.x = t.x + Math.sin(t.rumo) * d - Math.cos(t.rumo) * u;
  alvo.z = t.z + Math.cos(t.rumo) * d + Math.sin(t.rumo) * u;
  return alvo;
}

/** Quanto a curva encurta o passo: quem corre por dentro da esquina anda menos chão. */
export function escalaDaCurva(s: number, u: number): number {
  const t = TRECHOS[ruaEm(s)]!;
  return s > t.ate && t.rua.vira ? Math.max(0.3, (PAREDE - u * t.rua.vira) / PAREDE) : s < t.de ? escalaDaChegada(s, u) : 1;
}

function escalaDaChegada(s: number, u: number): number {
  const anterior = TRECHOS[ruaEm(s) - 1];
  return anterior ? Math.max(0.3, (PAREDE - u * anterior.rua.vira) / PAREDE) : 1;
}

/** Está numa esquina, com `folga` metros antes e depois. */
export const naEsquina = (s: number, folga = 0) =>
  TRECHOS.some((t, i) => t.rua.vira !== 0 && s > t.ate - folga && s < TRECHOS[i + 1]!.de + folga);

const triangulo = (x: number) => Math.abs(x - Math.floor(x) - 0.5) * 4 - 1;
/**
 * Serrilhado da racha: metros que a beira avança em `u`. As duas beiras têm o mesmo, por isso se
 * encaixam. Fase negativa é a fenda do fim, com dentes três vezes maiores.
 */
export const dente = (u: number, fase: number) =>
  (fase < 0 ? 1.35 : 0.42) * triangulo(u * 0.17 + fase) + (fase < 0 ? 0.55 : 0.24) * triangulo(u * 0.47 + fase * 2.3) + 0.1 * triangulo(u * 1.31 + fase * 4.1);
export const FASE_DA_FENDA = -0.3;
/** O mesmo serrilhado, na placa de vídeo. */
export const DENTE = /* glsl */ `
  float triangulo(float x) { return abs(fract(x) - 0.5) * 4.0 - 1.0; }
  float dente(float u, float fase) {
    return (fase < 0.0 ? 1.35 : 0.42) * triangulo(u * 0.17 + fase) + (fase < 0.0 ? 0.55 : 0.24) * triangulo(u * 0.47 + fase * 2.3) + 0.1 * triangulo(u * 1.31 + fase * 4.1);
  }`;
