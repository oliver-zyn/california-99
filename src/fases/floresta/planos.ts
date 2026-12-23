import type { LimitesDoOlhar } from '../../motor/olhar';
import type { Vista } from './camera';

const GRAU = Math.PI / 180;

/** Sempre pelas costas. Com perigo por perto a câmera só recua e sobe, devagar. */
export const VISTA = {
  trilha: { volta: 0.1, distancia: 2.7, altura: 1.62, mira: 1.24, desvio: 0.42, campo: 52 },
  /** O urso corre atrás dele: a câmera fica atrás do urso, por cima do lombo. */
  fuga: { volta: 0, distancia: 5.2, altura: 2.6, mira: 1, desvio: 0.42, campo: 56 },
  /** Acima da cabeça de quem está em volta dele. */
  roda: { volta: 0, distancia: 3.4, altura: 2.7, mira: 0.95, desvio: 0.3, campo: 60 },
  // A altura conta do trilho embaixo da câmera, não dos pés: ver `filmarMina`.
  mina: { volta: 0, distancia: 4.2, altura: 1.92, mira: 1.2, desvio: 0.25, campo: 54 },
  voo: { volta: 0, distancia: 4.6, altura: 1.4, mira: 1.5, desvio: 0.7, campo: 60 },
} satisfies Record<string, Vista>;

/** No túnel e na árvore cabe girar menos que na trilha. */
export const OLHAR_NA_MINA: LimitesDoOlhar = { lado: 38 * GRAU, cima: 8 * GRAU, baixo: 14 * GRAU };
export const OLHAR_NA_ARVORE: LimitesDoOlhar = { lado: 60 * GRAU, cima: 12 * GRAU, baixo: 24 * GRAU };
