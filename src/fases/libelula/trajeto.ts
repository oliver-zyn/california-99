import type { Vector3 } from 'three';
import { TAU, degrau, limitar, misturar } from '../../motor/contas';
import { Sorteio } from '../../motor/sorteio';

/** Metros ao longo do trajeto em que cada parte começa. */
export const CIDADE = 105;
export const CEU = 1500;
export const FIM = 2830;

const PASSO_DA_TABELA = 2;
const ANTES = 400;
const DEPOIS = 1300;

/**
 * Curva que passa pelo meio do corredor. Tudo na fase tem o lugar dado por `s` (metros de avanço),
 * `u` (metros para a esquerda, como o +X do motor) e `v` (metros acima da curva).
 */
export class Trajeto {
  readonly #x: Float64Array;
  readonly #z: Float64Array;
  readonly #ondas: readonly (readonly [amplitude: number, comprimento: number, comeco: number])[];

  constructor(semente: number) {
    const s = new Sorteio(semente * 31 + 7);
    const lado = s.chance(0.5) ? 1 : -1;
    this.#ondas = [
      [0.56 * lado, s.entre(880, 1040), s.entre(0, 0.6)],
      [0.17 * lado, s.entre(400, 470), s.entre(0, TAU)],
    ];
    const n = Math.ceil((ANTES + FIM + DEPOIS) / PASSO_DA_TABELA) + 2;
    this.#x = new Float64Array(n);
    this.#z = new Float64Array(n);
    let x = 0;
    let z = -ANTES;
    for (let i = 0; i < n; i++) {
      this.#x[i] = x;
      this.#z[i] = z;
      const rumo = this.rumo(i * PASSO_DA_TABELA - ANTES + PASSO_DA_TABELA / 2);
      x += Math.sin(rumo) * PASSO_DA_TABELA;
      z += Math.cos(rumo) * PASSO_DA_TABELA;
    }
  }

  /** Direção do trajeto em radianos: 0 é +Z, positivo vira para a esquerda (+X). */
  rumo(s: number): number {
    let r = 0;
    for (const [amplitude, comprimento, comeco] of this.#ondas) r += amplitude * Math.sin((s / comprimento) * TAU + comeco);
    return r * degrau(20, 330, s);
  }

  /** Quanto o rumo muda por metro. */
  curva(s: number): number {
    return (this.rumo(s + 1) - this.rumo(s - 1)) / 2;
  }

  /** Altitude do meio do corredor. */
  altura(s: number): number {
    return 60 + 5 * Math.sin(s / 140) * degrau(60, 300, s) + 185 * degrau(CEU - 60, CEU + 420, s) + 90 * degrau(CEU + 500, FIM, s);
  }

  /** Até onde dá para ir para cada lado. */
  largura(s: number): number {
    return misturar(misturar(13, 25, degrau(20, CIDADE + 20, s)), 42, degrau(CEU - 40, CEU + 200, s));
  }

  /** Até onde dá para subir e descer. */
  folga(s: number): number {
    return misturar(misturar(12, 21, degrau(20, CIDADE + 20, s)), 30, degrau(CEU - 40, CEU + 200, s));
  }

  ponto(s: number, u: number, v: number, alvo: Vector3): Vector3 {
    const k = limitar((s + ANTES) / PASSO_DA_TABELA, 0, this.#x.length - 1.001);
    const i = Math.floor(k);
    const t = k - i;
    const rumo = this.rumo(s);
    return alvo.set(
      misturar(this.#x[i]!, this.#x[i + 1]!, t) + Math.cos(rumo) * u,
      this.altura(s) + v,
      misturar(this.#z[i]!, this.#z[i + 1]!, t) - Math.sin(rumo) * u,
    );
  }
}
