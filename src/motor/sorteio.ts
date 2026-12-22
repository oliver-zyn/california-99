/** Sorteio com semente: a mesma semente dá sempre a mesma fase. */
export class Sorteio {
  #estado: number;

  constructor(semente: number) {
    this.#estado = (Math.imul(semente | 0, 0x9e3779b1) ^ 0x6d2b79f5) >>> 0;
  }

  /** De 0 (incluso) a 1 (excluso). */
  valor(): number {
    this.#estado = (this.#estado + 0x6d2b79f5) >>> 0;
    let t = this.#estado;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  entre(minimo: number, maximo: number): number {
    return minimo + (maximo - minimo) * this.valor();
  }

  inteiro(minimo: number, maximo: number): number {
    return Math.floor(this.entre(minimo, maximo + 1));
  }

  escolher<T>(itens: readonly T[]): T {
    return itens[Math.floor(this.valor() * itens.length)]!;
  }

  chance(probabilidade: number): boolean {
    return this.valor() < probabilidade;
  }
}

function embaralhar(x: number, y: number, semente: number): number {
  let h = Math.imul(x, 0x27d4eb2d) ^ Math.imul(y, 0x165667b1) ^ Math.imul(semente, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** `n` dentro de `periodo`. Sem período, o próprio `n`. */
const volta = (n: number, periodo: number) => (periodo > 0 ? ((n % periodo) + periodo) % periodo : n);
const suave = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);

/**
 * Ruído suave de -1 a 1. Com `periodo`, repete a cada `periodo` unidades (para texturas sem emenda).
 * `periodoY` serve à textura que não é quadrada.
 */
export function ruido(x: number, y: number, semente = 0, periodo = 0, periodoY = periodo): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const fx = suave(x - xi);
  const fy = suave(y - yi);
  const x0 = volta(xi, periodo);
  const x1 = volta(xi + 1, periodo);
  const y0 = volta(yi, periodoY);
  const y1 = volta(yi + 1, periodoY);
  const a = embaralhar(x0, y0, semente);
  const b = embaralhar(x1, y0, semente);
  const c = embaralhar(x0, y1, semente);
  const d = embaralhar(x1, y1, semente);
  return (a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy) * 2 - 1;
}

/** Soma de oitavas de `ruido`, de cerca de -1 a 1. */
export function fractal(x: number, y: number, oitavas = 4, semente = 0, periodo = 0, periodoY = periodo): number {
  let soma = 0;
  let amplitude = 0.5;
  let escala = 1;
  for (let i = 0; i < oitavas; i++) {
    soma += amplitude * ruido(x * escala, y * escala, semente + i * 17, periodo * escala, periodoY * escala);
    amplitude *= 0.5;
    escala *= 2;
  }
  return soma;
}
