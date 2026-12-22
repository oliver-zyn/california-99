import { misturar } from '../../motor/contas';
import type { Vista } from './camera';

export const NAVE_MAE = 2150;
export const MAQUINA = 2500;
/** Onde RAY se prepara para saltar. */
export const SALTO = MAQUINA + 36;

/** Um plano de câmera dentro da cena: começa em `de` e escorrega até `para`. Entre um e outro há corte. */
export interface Plano {
  /** Até que parte da cena ele vai, de 0 a 1. */
  ate: number;
  de: Vista;
  para: Vista;
}

/** Trecho sem perigo em que a câmera do clipe entra. */
export interface Cena {
  s0: number;
  s1: number;
  /** Sem planos, a câmera é da própria fase: a que acompanha MILO e a que acompanha BUCK. */
  planos: readonly Plano[];
}

const vista = (v: Partial<Vista>): Vista => ({ volta: Math.PI, distancia: 3.3, altura: 1.35, mira: 0.62, desvio: 0, campo: 52, gira: 0.75, torta: 0, ...v });
const plano = (ate: number, de: Partial<Vista>, para: Partial<Vista>): Plano => ({ ate, de: vista(de), para: vista({ ...de, ...para }) });

export const CENAS: readonly Cena[] = [
  {
    s0: 276,
    s1: 466,
    planos: [
      // Silhueta de lado contra a parede branca, o corpo de perto e a cabeça verde vindo na lente.
      plano(0.3, { volta: -0.8, distancia: 5, altura: 0.2, mira: 0.45, campo: 52, torta: 0.2 }, { volta: -1.4, distancia: 4.2 }),
      plano(0.54, { volta: -2.3, distancia: 3.2, altura: 1.05, mira: 0.62, campo: 50, torta: 0.42 }, { volta: -2.7, distancia: 3, torta: 0.34 }),
      plano(1, { volta: -2.75, distancia: 3.9, altura: 0.35, mira: 0.75, desvio: -0.25, campo: 56, torta: -0.44 }, { volta: -3.2, distancia: 3.5, altura: 0.7, torta: -0.34 }),
    ],
  },
  {
    s0: 800,
    s1: 980,
    planos: [
      plano(0.42, { volta: 2.95, distancia: 3.5, altura: 2, mira: 0.5, campo: 56, torta: 0.46 }, { volta: 3.2, distancia: 3.7, altura: 1.4, torta: 0.35 }),
      plano(1, { volta: 3.3, distancia: 3.5, altura: 0.75, mira: 0.62, desvio: 0.2, campo: 54, torta: -0.36 }, { volta: 2.95, distancia: 2.8, altura: 1.35, mira: 0.55, desvio: 0, torta: -0.46 }),
    ],
  },
  {
    s0: 1112,
    s1: 1278,
    planos: [
      plano(0.5, { volta: 3.08, distancia: 2.7, altura: 1.4, mira: 0.62, campo: 52, torta: 0.36 }, { distancia: 3, altura: 1.5, torta: 0.46 }),
      plano(1, { volta: 3.2, distancia: 3.7, altura: 1.6, mira: 0.35, campo: 56, torta: -0.42 }, { volta: 3.05, distancia: 4.1, altura: 1.9, torta: -0.35 }),
    ],
  },
  {
    // A cidade ficando para trás, na saída para o céu.
    s0: 1462,
    s1: 1544,
    planos: [plano(1, { volta: 3.25, distancia: 3.7, altura: 0.9, mira: 0.6, campo: 54, torta: 0.36 }, { volta: 2.95, distancia: 3.2, altura: 1.35, torta: 0.46 })],
  },
  {
    s0: 1800,
    s1: 1960,
    planos: [
      plano(0.36, { volta: 0.75, distancia: 4.6, altura: 0.7, mira: 0.4, campo: 54, torta: 0.1 }, { volta: 1.6, distancia: 4.2 }),
      plano(0.66, { volta: 2.5, distancia: 3.7, altura: 2.1, mira: 0.3, campo: 58, torta: 0.3 }, { volta: 2.95, distancia: 3.4, altura: 1.7 }),
      plano(1, { volta: -1.9, distancia: 3.9, altura: -0.35, mira: 0.5, campo: 54, torta: 0.08 }, { volta: -1.3, distancia: 4.1, altura: 0.1 }),
    ],
  },
  // A nave-mãe com BUCK despencando dela, e MILO na máquina de madeira: a câmera é da fase.
  { s0: NAVE_MAE - 46, s1: NAVE_MAE + 106, planos: [] },
  { s0: MAQUINA - 104, s1: SALTO, planos: [] },
];
export const CENA_DA_NAVE = 5;
export const CENA_DA_MAQUINA = 6;

/** Trechos em que o grupo passa na sombra e vira silhueta: contra a parede branca e, atrás do dirigível, contra o céu. */
export const SILHUETAS: readonly (readonly [s0: number, s1: number])[] = [[292, 336], [1904, 1938]];

/** Em que cena e em que plano o voo está; -1 fora delas. */
export function planoEm(s: number): { cena: number; plano: number; k: number } {
  const cena = CENAS.findIndex(c => s > c.s0 && s < c.s1);
  if (cena < 0) return { cena, plano: -1, k: 0 };
  const { s0, s1, planos } = CENAS[cena]!;
  const onde = (s - s0) / (s1 - s0);
  if (!planos.length) return { cena, plano: -1, k: onde };
  const plano = Math.max(0, planos.findIndex(p => onde <= p.ate));
  const comeco = plano ? planos[plano - 1]!.ate : 0;
  return { cena, plano, k: (onde - comeco) / (planos[plano]!.ate - comeco) };
}

export function misturarVistas(a: Vista, b: Vista, k: number, alvo: Vista): Vista {
  for (const campo of Object.keys(a) as (keyof Vista)[]) alvo[campo] = misturar(a[campo], b[campo], k);
  return alvo;
}
