import type { Vista } from './camera';
import type { Trilho } from './trilho';
import { VAO } from './trilho';

/** Planos que seguem as costas de quem joga. `volta` positiva põe a câmera à direita dele, e o que está à frente vai para a direita da tela. */
export const VISTA = {
  // Nos planos da mina (`mina`, `entrada` e `curva`) a altura conta do trilho embaixo da câmera, não dos pés: ver `filmarMina`.
  trilha: { volta: 0.1, distancia: 2.7, altura: 1.62, mira: 1.24, desvio: 0.42, campo: 52 },
  lado: { volta: 1.05, distancia: 2.5, altura: 0.75, mira: 1.02, desvio: 0.25, campo: 52 },
  urso: { volta: 0.34, distancia: 2.5, altura: 1.35, mira: 1.55, desvio: -0.5, campo: 50 },
  fuga: { volta: 0.62, distancia: 3.6, altura: 1.7, mira: 1.1, desvio: 0.2, campo: 58 },
  cacador: { volta: 0.34, distancia: 2.4, altura: 1.6, mira: 1.36, desvio: -0.4, campo: 50 },
  chute: { volta: 0.5, distancia: 3.3, altura: 1.35, mira: 1.25, desvio: 0, campo: 54 },
  roda: { volta: 0.18, distancia: 3, altura: 1.75, mira: 1.2, desvio: 0.3, campo: 56 },
  mina: { volta: 0, distancia: 4.2, altura: 1.92, mira: 1.2, desvio: 0.25, campo: 54 },
  entrada: { volta: 0.42, distancia: 3.9, altura: 2, mira: 1.2, desvio: 0.2, campo: 54 },
  curva: { volta: -0.3, distancia: 3.7, altura: 2, mira: 1.15, desvio: 0.2, campo: 58 },
  voo: { volta: 0.25, distancia: 4.6, altura: 1.4, mira: 1.5, desvio: 0.7, campo: 60 },
} satisfies Record<string, Vista>;

/** Planos presos ao carrinho: lugar da câmera e do que ela olha, no espaço dele. */
export const NO_CARRINHO = {
  dentro: { de: [-0.42, 2.42, -1], para: [0.12, 1.25, 1.6], campo: 74 },
  rente: { de: [1.4, 1.72, -2.7], para: [-0.1, 1.45, 2.2], campo: 66 },
} as const;

export type PlanoDaMina = 'mina' | 'entrada' | 'curva' | keyof typeof NO_CARRINHO;

/** Que plano vale a `s` metros do trilho. Os cortes ficam onde nenhum perigo chega em menos de um segundo. */
export function planoDaMina(trilho: Trilho, s: number): PlanoDaMina {
  const viga = trilho.perigos[0]!.s;
  const depois = trilho.vao + VAO.comprimento;
  if (s < 15) return 'entrada';
  if (s > 34 && s < 54) return 'curva';
  if (s > viga + 5 && s < viga + 24) return 'dentro';
  if (s > trilho.junta + 1 && s < trilho.junta + 17) return 'rente';
  if (s > depois + 38 && s < depois + 56) return 'dentro';
  return 'mina';
}

/** Metros que um plano precisa ter pela frente para valer a troca. */
const DURA = 12;

/** O plano a `s` metros para quem vem de `atual`. No fim de um trecho não troca: seria um corte de poucos quadros. */
export function seguirNaMina(trilho: Trilho, s: number, atual: PlanoDaMina | null): PlanoDaMina {
  const novo = planoDaMina(trilho, s);
  return atual === 'mina' && planoDaMina(trilho, s + DURA) !== novo ? 'mina' : novo;
}

export type PlanoAPe = 'trilha' | 'lado' | 'urso' | 'fuga' | 'cacador' | 'chute' | 'roda';

/** Entrar nestes planos, ou sair do de lado, é corte seco; entre os outros a câmera desliza. */
export const CORTA = (de: PlanoAPe | null, para: PlanoAPe): boolean =>
  de === null || para === 'urso' || para === 'cacador' || para === 'lado' || de === 'lado';
