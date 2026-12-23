import type { Acao, Entrada } from './entrada';
import type { Olhar } from './olhar';
import type { Placar } from './placar';

export interface Cena {
  /** Segundos. Sem isto a cinemática só acaba com `terminar` ou com o jogador pulando. */
  duracao?: number;
  /** Padrão: dá para pular. */
  pulavel?: boolean;
  /** Roda antes do passo da fase, uma vez só, quando ela acaba. `pulou` diz se foi o jogador. */
  aoAcabar?: (pulou: boolean) => void;
}

/** A parte da cinemática que a fase vê. */
export interface Cinematica {
  readonly ativa: boolean;
  /** Segundos desde o começo. */
  readonly tempo: number;
  /** Faixas pretas, nada tira vida, o relógio espera e a fase não recebe comando nenhum. */
  comecar(cena?: Cena): void;
  terminar(): void;
}

/** Quem ainda aperta o botão que trouxe até aqui não quer pular a cena. */
const ANTES_DE_PULAR = 0.4;
/** Fazem a cena acabar, então só voltam a valer depois de soltos. */
const PULAM: readonly Acao[] = ['pular', 'acao'];
const PARADO = { x: 0, y: 0 };

/** Fica entre o jogador e a fase: a fase lê `entrada`, que se cala durante a cinemática. */
export class Cinema implements Cinematica {
  ativa = false;
  tempo = 0;
  readonly entrada: Entrada;
  #cena: Cena = {};
  /** Apertados quando a cena acabou: não valem como toque nem como segurar. */
  readonly #presos = new Set<Acao>();

  constructor(
    private readonly crua: Entrada,
    private readonly placar: Placar,
    private readonly olhar: Olhar,
  ) {
    const vale = (acao: Acao) => !this.ativa && !this.#presos.has(acao);
    const cinema = this;
    this.entrada = {
      get mover() {
        return cinema.ativa ? PARADO : crua.mover;
      },
      segurando: acao => vale(acao) && crua.segurando(acao),
      apertou: acao => vale(acao) && crua.apertou(acao),
      soltou: acao => vale(acao) && crua.soltou(acao),
      vibrar: (forca, segundos) => crua.vibrar(forca, segundos),
    };
  }

  get pulavel(): boolean {
    return this.ativa && this.#cena.pulavel !== false;
  }

  comecar(cena: Cena = {}): void {
    this.#cena = cena;
    this.tempo = 0;
    this.#virar(true);
  }

  terminar(): void {
    this.#acabar(false);
  }

  /** Uma vez por passo, antes do passo da fase. */
  passo(dt: number): void {
    const { crua } = this;
    for (const acao of this.#presos) {
      // No passo em que ele solta ainda está preso, para a fase não ver um "soltou" sem o "apertou".
      if (crua.apertou(acao) || (!crua.segurando(acao) && !crua.soltou(acao))) this.#presos.delete(acao);
    }
    if (!this.ativa) return;
    this.tempo += dt;
    const { duracao = Infinity } = this.#cena;
    if (this.pulavel && this.tempo > ANTES_DE_PULAR && PULAM.some(acao => crua.apertou(acao))) this.#acabar(true);
    // A soma dos passos fica um fio abaixo da conta redonda.
    else if (this.tempo > duracao - 1e-6) this.#acabar(false);
  }

  #acabar(pulou: boolean): void {
    if (!this.ativa) return;
    this.#virar(false);
    for (const acao of PULAM) if (this.crua.segurando(acao)) this.#presos.add(acao);
    this.#cena.aoAcabar?.(pulou);
  }

  #virar(ativa: boolean): void {
    this.ativa = this.placar.parado = ativa;
    this.olhar.solto = !ativa;
    this.olhar.zerar();
  }
}
