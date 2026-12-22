export const TAU = Math.PI * 2;

export const limitar = (v: number, minimo: number, maximo: number) => (v < minimo ? minimo : v > maximo ? maximo : v);
export const misturar = (a: number, b: number, t: number) => a + (b - a) * t;

/** 0 antes de `a`, 1 depois de `b`, com entrada e saída suaves. */
export function degrau(a: number, b: number, v: number): number {
  const t = limitar((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

/** Aproxima `atual` de `alvo` do mesmo jeito em qualquer taxa de quadros. `taxa` por segundo. */
export const aproximar = (atual: number, alvo: number, taxa: number, dt: number) =>
  alvo + (atual - alvo) * Math.exp(-taxa * dt);

/** Diferença entre ângulos, de -PI a PI. */
export function giroCurto(de: number, para: number): number {
  let d = (para - de) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return d;
}

export const saidaCubica = (t: number) => 1 - (1 - t) ** 3;
export const entradaSaida = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

/** Mola amortecida: `valor` persegue `alvo` com peso. */
export class Mola {
  valor = 0;
  velocidade = 0;
  constructor(
    public rigidez: number,
    public amortecimento: number,
  ) {}

  passo(alvo: number, dt: number): number {
    this.velocidade += ((alvo - this.valor) * this.rigidez - this.velocidade * this.amortecimento) * dt;
    this.valor += this.velocidade * dt;
    return this.valor;
  }

  parar(valor = 0): void {
    this.valor = valor;
    this.velocidade = 0;
  }
}
