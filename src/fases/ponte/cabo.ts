import type { Vector3 } from 'three';
import { degrau, limitar } from '../../motor/contas';
import { Sorteio } from '../../motor/sorteio';

/** Raio do cabo principal. */
export const RAIO = 0.55;
/** Metros de torre a torre. */
export const VAO = 500;
/** Alturas a partir da pista de carros. */
export const ALTO = 76;
export const BAIXO = 7;
export const MAR = -67;
export const TORRES = [0, VAO, VAO * 2, VAO * 3] as const;
/** Onde o último cabo chega à pista. */
export const FIM = VAO * 3 + 250;
/** Do cabo do jogador (x = 0) ao outro, que fica à esquerda dele. */
export const LARGURA = 27;
const CHEGADA = 6.5;

function parabola(z: number): number {
  if (z > TORRES[3]) {
    const t = (z - TORRES[3]) / (FIM - TORRES[3]);
    return ALTO + (CHEGADA - ALTO) * t - 4 * 7 * t * (1 - t);
  }
  const t = (((z % VAO) + VAO) % VAO) / VAO;
  return ALTO - 4 * (ALTO - BAIXO) * t * (1 - t);
}

/** Altura do meio do cabo. No alto da torre ele dobra numa sela, sem quina. */
export function eixo(z: number): number {
  const daTorre = Math.abs(z - Math.round(limitar(z / VAO, -1, 3)) * VAO);
  if (daTorre > 10) return parabola(z);
  const w = 6 * (1 - degrau(4, 10, daTorre)) + 0.001;
  let soma = 0;
  for (let i = -4; i <= 4; i++) soma += parabola(z + (i / 4) * w);
  return soma / 9;
}

/** Quanto o cabo sobe por metro. */
export const ladeira = (z: number) => eixo(z + 0.5) - eixo(z - 0.5);

/** O cabo visto como o chão que a prancha da neve conhece. O equilíbrio de lado é da fase. */
export const chaoDoCabo = {
  // O cabo é inclinado: na vertical, a casca fica um pouco mais longe do meio que o raio.
  altura: (_x: number, z: number) => eixo(z) + RAIO * Math.hypot(1, ladeira(z)),
  normal(_x: number, z: number, alvo: Vector3): Vector3 {
    return alvo.set(0, 1, -ladeira(z)).normalize();
  },
  centroEm: () => 0,
  uEm: (x: number) => x,
  larguraEm: () => 1000,
};

export interface Obstaculo {
  z: number;
  tipo: 'lampada' | 'barreira';
  altura: number;
}
export interface Rajada {
  /** Onde o vento pega; o aviso vem antes. */
  z: number;
  /** 1 empurra para a direita da tela. */
  lado: -1 | 1;
}
export interface Percurso {
  obstaculos: Obstaculo[];
  rajadas: Rajada[];
  estrelas: { z: number; altura: number }[];
  gaivotas: number[];
}

/** Trecho depois da torre em que o jogador ainda está no ar ou acabou de pousar. */
export const LIVRE_DEPOIS = 175;
/** Onde o salto da torre ganha impulso. */
export const RAMPA = 17;

export function sortearPercurso(semente: number): Percurso {
  const s = new Sorteio(semente * 13 + 7);
  const p: Percurso = { obstaculos: [], rajadas: [], estrelas: [], gaivotas: [] };
  for (let n = 0; n < 4; n++) {
    const de = TORRES[n]! + (n ? LIVRE_DEPOIS : 120);
    const ate = n < 3 ? TORRES[n + 1]! - 75 : FIM - 70;
    let z = de + s.entre(0, 12);
    // Vento e obstáculo se alternam: um problema de cada vez.
    let vento = s.chance(0.5);
    while (z < ate) {
      if (vento) p.rajadas.push({ z, lado: s.chance(0.5) ? 1 : -1 });
      else {
        const tipo = s.chance(0.5) ? 'lampada' : 'barreira';
        p.obstaculos.push({ z, tipo, altura: tipo === 'lampada' ? 0.5 : 0.62 });
        if (n && s.chance(0.6)) p.gaivotas.push(z - s.entre(20, 26));
      }
      z += (vento ? 62 : 50) - n * 3 + s.entre(0, 16);
      vento = !vento;
    }
  }
  // Estrelas: por cima de um obstáculo de cada vão e no alto do salto de duas torres.
  for (let n = 0; n < 3; n++) {
    const doVao = p.obstaculos.filter(o => o.z > TORRES[n]! && o.z < TORRES[n]! + VAO);
    const escolhido = doVao[s.inteiro(0, doVao.length - 1)];
    if (escolhido) p.estrelas.push({ z: escolhido.z, altura: 2.1 });
  }
  p.estrelas.push({ z: TORRES[1] + 17, altura: 11.5 }, { z: TORRES[2] + 17, altura: 11.5 });
  p.estrelas.sort((a, b) => a.z - b.z);
  return p;
}
