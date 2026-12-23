import type { Trilho, Vista } from './planos';

/** Os planos das cinemáticas da fase, na ordem em que aparecem. Tempos em segundos. */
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

/** O pouso da segunda torre começa em pleno voo, estes segundos antes, e acaba estes depois. */
export const DO_POUSO = { antes: 1.3, depois: 1.5 };

/** Ele cai para a câmera com a torre inteira atrás, pousa e passa rente à lente, no meio das faíscas. */
export const POUSANDO: Trilho = [
  [0, v(-2.6, 2.7, 1.7, 0.85, 0.1, 64)],
  [0.6, v(-3.1, 3.1, 0.8, 0.9, 0.1, 62)],
  [DO_POUSO.antes, v(-3.05, 3, 0.35, 0.95, 0.2, 58)],
  [DO_POUSO.antes + 0.6, v(-3.35, 2.3, 0.7, 0.95, 0.1, 58)],
  [DO_POUSO.antes + DO_POUSO.depois, v(-3.75, 1.95, 1.2, 1.02, 0.15, 58)],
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
