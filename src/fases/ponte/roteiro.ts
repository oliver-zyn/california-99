import type { Trilho, Vista } from './planos';

/** Os planos de câmera da fase, na ordem em que aparecem. Tempos em segundos. */
const v = (volta: number, distancia: number, altura: number, mira: number, desvio: number, campo: number, rola = 0): Vista => ({
  volta, distancia, altura, mira, desvio, campo, rola,
});

/** 0 na subida, 1 na descida mais forte. */
export const abaixo = (ladeira: number) => Math.max(0, -ladeira) / 0.6;

/** Logo depois da queda da abertura: de cima e de fora, com a pista e o outro cabo fugindo para a torre. */
export const DE_CIMA: Trilho = [
  // Onde a câmera da queda está quando ele bate no cabo.
  [0, v(0.227, 4, 4.6, 1.88, 0.47, 60)],
  [0.55, v(0.55, 2.9, 2.7, 0.8, 0.25, 62)],
  [1, v(0.38, 2.7, 2.6, 0.82, 0.38, 62)],
  [1.6, v(0.05, 2.8, 2.2, 0.98, 0.6, 62)],
];

/** Subindo para cada torre: a câmera sai de trás e abre para o lado, sem perder a torre de vista. */
export const SUBINDO: readonly Trilho[] = [
  [],
  [[1.1, v(0.42, 2.9, 1.25, 1, 0.35, 60)], [2.6, v(0.78, 2.8, 1.5, 1, -0.35, 62)]],
  [[1.2, v(0.3, 2.6, 0.6, 0.98, 0.1, 64)], [2.6, v(0.12, 2.7, 0.35, 0.98, 0.1, 66)]],
  [[1.1, v(-0.42, 2.9, 1.5, 1, 0.2, 60)], [2.6, v(-0.78, 2.8, 1.9, 1, 0.5, 62)]],
];

/**
 * O salto de cada torre, da decolagem ao pouso e ao rosto. `ar` é quanto dura o voo: o plano encolhe e estica com ele.
 * A volta passa pelo lado de fora da ponte: a torre entra pela direita e o sol pela esquerda.
 */
export function depoisDaTorre(n: number, ar: number): Trilho {
  const k = ar / 3.1;
  if (n === 1) {
    return [
      [0.4 * k, v(1.3, 3, 1.6, 0.9, 0, 62)],
      [0.95 * k, v(2.3, 2.9, 2.5, 0.8, -0.1, 64)],
      [1.5 * k, v(3.1, 2.8, 2, 0.85, -0.3, 64)],
      [2.1 * k, v(3.45, 3, 1.2, 0.85, -0.45, 62)],
      [ar - 0.5, v(3.52, 3.5, 0.75, 0.9, -0.5, 60)],
      [ar, v(3.4, 3.1, 0.45, 0.95, -0.3, 58)],
      [ar + 0.6, v(2.8, 2.4, 0.95, 0.9, 0, 58)],
      [ar + 1.5, v(2.5, 1.95, 1.15, 1.02, 0.12, 58)],
    ];
  }
  if (n === 2) {
    // Atravessa a pista: a torre fica inteira no meio, atrás dele.
    return [
      [0.5 * k, v(-0.4, 2.7, 1.5, 0.9, 0, 64)],
      [1.1 * k, v(-1.6, 2.6, 2.1, 0.8, 0.1, 64)],
      [1.7 * k, v(-2.6, 2.7, 1.7, 0.85, 0.1, 64)],
      [2.4 * k, v(-3.1, 3.1, 0.8, 0.9, 0.1, 62)],
      [ar, v(-3.05, 3, 0.35, 0.95, 0.2, 58)],
      [ar + 0.6, v(-3.35, 2.3, 0.7, 0.95, 0.1, 58)],
      [ar + 1.5, v(-3.75, 1.95, 1.2, 1.02, 0.15, 58)],
    ];
  }
  // De cima, com a pista lá embaixo; depois ele cai para a câmera.
  return [
    [0.5 * k, v(-0.5, 2.8, 2.8, 0.6, 0.1, 66)],
    [1.2 * k, v(0.3, 2.4, 3.2, 0.5, 0, 68)],
    [1.8 * k, v(1.7, 2.9, 2.2, 0.8, 0, 66)],
    [2.5 * k, v(3.2, 3.4, 0.8, 0.85, -0.4, 62)],
    [ar, v(3.3, 2.9, 0, 1, -0.3, 60)],
    [ar + 0.6, v(2.7, 2.1, 0.3, 1, 0.05, 62)],
    [ar + 1.5, v(2.1, 2, 1, 1, 0.15, 62)],
  ];
}

/** Um trecho sem perigo por vão, cada um com o seu plano. */
export const RESPIROS: readonly Trilho[] = [
  // De lado, com a pista e o outro cabo atrás.
  [[0, v(1.35, 3, 1.5, 0.95, -0.3, 58)], [2, v(1.75, 2.7, 1.1, 1, 0.2, 56)]],
  // De frente, rente ao cabo.
  [[0, v(2.9, 2.9, 0.2, 0.95, 0.1, 60)], [2, v(2.6, 2.2, 0.45, 1.02, 0.15, 58)]],
  // Desce sem corte até colar na prancha, por trás.
  [[0.7, v(-0.5, 1.9, 0.35, 0.9, 0.2, 66)], [1.6, v(-0.25, 2.2, 0.55, 0.95, 0.2, 64)]],
];

export const PARA_A_CARRETA: Trilho = [
  [0.45, v(-0.35, 3.1, 1.9, 0.8, 0, 64)],
  [1.5, v(-1.05, 3.1, 1.6, 0.8, 0, 62)],
];

/** Rosto dele, quase de frente, com a ponte inteira atrás. */
export const NA_CARRETA: Trilho = [
  [0, v(2.9, 2.6, 0.95, 1.05, -0.25, 54)],
  [1.4, v(3, 1.6, 1.3, 1.32, -0.08, 50)],
];
