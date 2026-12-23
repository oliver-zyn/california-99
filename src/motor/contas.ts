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

/**
 * Chega ao alvo no tempo de `aproximar` com a mesma `taxa`, mas sai do lugar devagar. Quando o alvo pula, `aproximar`
 * arranca na velocidade máxima de um quadro para o outro, e na câmera isso é um tranco.
 */
export class Deslize {
  velocidade = 0;
  constructor(public valor = 0) {}

  passo(alvo: number, taxa: number, dt: number): number {
    return (this.valor = alvo - this.#falta(alvo - this.valor, taxa, dt));
  }

  /** O mesmo com ângulos, pelo lado mais curto. */
  girar(alvo: number, taxa: number, dt: number): number {
    const falta = giroCurto(this.valor, alvo);
    return (this.valor += falta - this.#falta(falta, taxa, dt));
  }

  parar(valor: number): void {
    this.valor = valor;
    this.velocidade = 0;
  }

  /** Mola no amortecimento crítico, na conta exata: não passa do alvo parado nem muda com a taxa de quadros. */
  #falta(falta: number, taxa: number, dt: number): number {
    const w = taxa * 2;
    const k = (w * falta - this.velocidade) * dt;
    const cai = Math.exp(-w * dt);
    this.velocidade = (this.velocidade + w * k) * cai;
    return (falta + k) * cai;
  }
}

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
