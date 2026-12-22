export const PASSO = 1 / 60;
const MAXIMO_POR_QUADRO = 5;
/** Depois de uma travada ou da aba escondida, o jogo continua de onde parou, em segundos. */
const MAIOR_QUADRO = 0.25;

/** Um relógio que anda em `passo`, no instante que este desenho mostra: entre o passo anterior e o atual. */
export const noDesenho = (tempo: number, alfa: number): number => Math.max(0, tempo - (1 - alfa) * PASSO);

/** Passo de física fixo de 60 Hz, com o resto do tempo entregue ao desenho como `alfa` (0 a 1). */
export class Laco {
  #resto = 0;
  #congelado = 0;
  /** 1 é o tempo normal; menor que 1, câmera lenta. */
  velocidade = 1;

  constructor(
    private readonly passo: (dt: number) => void,
    private readonly desenhar: (alfa: number, dt: number) => void,
  ) {}

  /** Segura o jogo por alguns centésimos para dar peso a uma batida. O desenho continua. */
  congelar(segundos: number): void {
    this.#congelado = Math.max(this.#congelado, segundos);
  }

  quadro(real: number): void {
    const dt = Math.min(real, MAIOR_QUADRO);
    this.#resto += this.#descongelar(dt) * this.velocidade;
    let passos = 0;
    while (this.#resto >= PASSO - 1e-9) {
      if (passos === MAXIMO_POR_QUADRO) {
        this.#resto = 0;
        break;
      }
      this.passo(PASSO);
      this.#resto = Math.max(0, this.#resto - PASSO);
      // A batida segura já o que sobrou deste quadro: assim ela para no mesmo ponto em qualquer monitor.
      if (this.#congelado > 0 && this.velocidade > 0) this.#resto = this.#descongelar(this.#resto / this.velocidade) * this.velocidade;
      passos++;
    }
    this.desenhar(Math.min(1, this.#resto / PASSO), dt);
  }

  /** Gasta a pausa com o tempo dado e devolve o que sobrou dele. */
  #descongelar(tempo: number): number {
    const parado = Math.min(this.#congelado, tempo);
    this.#congelado -= parado;
    return tempo - parado;
  }

  zerar(): void {
    this.#resto = 0;
    this.#congelado = 0;
    this.velocidade = 1;
  }
}
