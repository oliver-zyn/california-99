import { FENDA, PAREDE, TRECHOS } from './trajeto';

/**
 * A planta da cidade, rua por rua. Cada rua tem o próprio espaço: `d` metros a partir do começo da
 * reta e `u` metros para a direita, sem limite. O grupo da rua leva isso para o mundo.
 */

/** Fundo dos prédios da avenida e comprimento das ruas que saem dela. */
export const FUNDO = 22;
const SAIDA = 30;
/** Ruas que se veem de ponta a ponta: a que segue reto depois de uma esquina e a que fica para trás dela. */
const LONGA = 74;

export interface Quadra {
  d0: number;
  d1: number;
  u0: number;
  u1: number;
  /** Para onde a fachada olha: ao longo de `u` (−1 ou 1) ou de `d`. */
  frente: 'u+' | 'u-' | 'd+' | 'd-';
  /** Quinas redondas da calçada, no começo e no fim da fachada. */
  quinas: [boolean, boolean];
  /** Torre que fecha a vista no fundo de uma rua. O marco é claro e mais estreito que ela: sobra céu dos lados. */
  fecho?: 'torre' | 'marco' | 'prefeitura';
}

/** Retângulo de asfalto. `ao` diz por onde corre a faixa amarela. */
export interface Asfalto {
  d0: number;
  d1: number;
  u0: number;
  u1: number;
  ao: 'd' | 'u' | null;
}

export interface Planta {
  quadras: Quadra[];
  asfaltos: Asfalto[];
}

export function plantaDa(i: number): Planta {
  const { rua, ate, de } = TRECHOS[i]!;
  const L = ate - de;
  const antes = TRECHOS[i - 1]?.rua.vira ?? 0;
  const quadras: Quadra[] = [];
  const asfaltos: Asfalto[] = [];
  const P = PAREDE;
  const saida = (c: number, lado: number, ambos: boolean, longe = SAIDA, fecho: Quadra['fecho'] = 'torre') => {
    // Rua lateral: um pedaço dela, com prédios dos dois lados e uma torre no fim.
    const [a, b] = [P + FUNDO, P + FUNDO + longe];
    const [u0, u1] = lado > 0 ? [a, b] : [-b, -a];
    quadras.push({ d0: c - P - FUNDO, d1: c - P, u0, u1, frente: 'd+', quinas: [false, false] });
    if (ambos) quadras.push({ d0: c + P, d1: c + P + FUNDO, u0, u1, frente: 'd-', quinas: [false, false] });
    const [t0, t1] = lado > 0 ? [b, b + FUNDO] : [-b - FUNDO, -b];
    const meio = fecho === 'marco' ? 6.4 : P + 8;
    quadras.push({ d0: c - meio, d1: c + meio, u0: t0, u1: t1, frente: lado > 0 ? 'u-' : 'u+', quinas: [false, false], fecho });
    asfaltos.push({ d0: c - P, d1: c + P, u0: lado > 0 ? P : -b - 2, u1: lado > 0 ? b + 2 : -P, ao: 'u' });
  };

  const inicio = i ? 0 : -44;
  const fim = rua.vira ? L : FENDA - de + 86;
  for (const lado of [-1, 1] as const) {
    // A esquina de trás já pertence à rua anterior; por fora, a fachada segue pela rua lateral.
    let de_ = !i ? inicio : lado === antes ? FUNDO : -(2 * P + FUNDO + LONGA);
    const linha = (d0: number, d1: number, quinas: [boolean, boolean]) =>
      quadras.push({ d0, d1, u0: lado > 0 ? P : -P - FUNDO, u1: lado > 0 ? P + FUNDO : -P, frente: lado > 0 ? 'u-' : 'u+', quinas });
    let redonda = false;
    if (i && lado !== antes) {
      // A rua de onde se vem segue reto depois da esquina.
      linha(de_, -2 * P, [false, true]);
      de_ = 0;
      redonda = true;
      saida(-P, lado, true, LONGA, 'marco');
    }
    for (const c of rua.cruzamentos) {
      linha(de_, c - P, [redonda, true]);
      de_ = c + P;
      redonda = true;
    }
    linha(de_, fim, [redonda, rua.vira !== 0]);
  }
  let d = inicio;
  for (const c of rua.cruzamentos) {
    asfaltos.push({ d0: d, d1: c - P, u0: -P, u1: P, ao: 'd' }, { d0: c - P, d1: c + P, u0: -P, u1: P, ao: null });
    d = c + P;
    saida(c, 1, true);
    saida(c, -1, true);
  }
  asfaltos.push({ d0: d, d1: fim, u0: -P, u1: P, ao: 'd' });
  if (rua.vira) {
    asfaltos.push({ d0: L, d1: L + 2 * P, u0: -P, u1: P, ao: null });
    saida(L + P, -rua.vira, false, LONGA, i ? 'torre' : 'prefeitura');
  } else {
    quadras.push({ d0: fim + 6, d1: fim + 6 + FUNDO, u0: -6.4, u1: 6.4, frente: 'd-', quinas: [false, false], fecho: 'marco' });
  }
  if (!i) quadras.push({ d0: inicio - FUNDO, d1: inicio, u0: -P - 8, u1: P + 8, frente: 'd+', quinas: [false, false], fecho: 'torre' });
  return { quadras, asfaltos };
}
