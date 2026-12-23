/** De onde veio o último comando: a tela mostra as teclas dele. */
export type Aparelho = 'teclado' | 'controle';

export type Comando =
  | 'mover'
  | 'lados'
  | 'cima'
  | 'baixo'
  | 'cimaOuBaixo'
  | 'pular'
  | 'acao'
  | 'especial'
  | 'olhar'
  | 'pausar';

/** Um comando e o que ele faz ali, em até 20 letras: `['pular', 'SALTAR']`. */
export type LinhaDeControle = readonly [comando: Comando, faz: string];
/** Os modos de uma fase, pelo nome que ela passa a `ctx.controles.modo`. */
export type Controles = Readonly<Record<string, readonly LinhaDeControle[]>>;

/** O que se escreve na tecla. `L` e `R` são os analógicos, como no próprio controle. */
export const TECLAS: Readonly<Record<Comando, Readonly<Record<Aparelho, string>>>> = {
  mover: { teclado: '← ↑ ↓ →', controle: 'L' },
  lados: { teclado: '← →', controle: 'L ← →' },
  cima: { teclado: '↑', controle: 'L ↑' },
  baixo: { teclado: '↓', controle: 'L ↓' },
  cimaOuBaixo: { teclado: '↑ ↓', controle: 'L ↑ ↓' },
  pular: { teclado: 'ESPAÇO', controle: 'A' },
  acao: { teclado: 'E', controle: 'X' },
  especial: { teclado: 'SHIFT', controle: 'RT' },
  olhar: { teclado: 'MOUSE', controle: 'R' },
  pausar: { teclado: 'ESC', controle: 'START' },
};

/** Valem em toda fase; a pausa os mostra depois dos da fase. */
export const GERAIS: readonly LinhaDeControle[] = [
  ['pular', 'PULAR A CENA'],
  ['pausar', 'PAUSA'],
];

const GIRAR: LinhaDeControle = ['olhar', 'GIRAR A CÂMERA'];
/** Segundos na tela a cada modo. */
export const MOSTRA = 6;
/** Quem voltou a um modo que acabou de ler, como depois de um agarrão, não lê tudo de novo. */
const LEMBRA = 45;
const ENTRA = 0.25;
const SAI = 0.5;

/** A parte da indicação que a fase vê. */
export interface ModosDaFase {
  /** O jogador passou a mandar neste modo da ficha: os controles dele aparecem. Repetir o mesmo não faz nada; `null` esconde. */
  modo(nome: string | null): void;
}

/** Quais controles estão na tela, e quanto. Quem desenha é o painel. */
export class Indicacao implements ModosDaFase {
  #atual: string | null = null;
  #visivel = false;
  #tempo = 0;
  #relogio = 0;
  /** Quando cada modo apareceu pela última vez. */
  readonly #vistos = new Map<string, number>();

  constructor(
    readonly controles: Controles,
    private readonly comOlhar: () => boolean,
  ) {}

  /** O último modo em que o jogador esteve. */
  get atual(): string | null {
    return this.#atual;
  }

  modo(nome: string | null): void {
    this.#visivel = nome !== null;
    if (nome === null || nome === this.#atual) return;
    if (!(nome in this.controles)) throw new Error(`A ficha da fase não declara os controles do modo "${nome}"`);
    this.#atual = nome;
    this.#tempo = this.#relogio - (this.#vistos.get(nome) ?? -Infinity) < LEMBRA ? MOSTRA : 0;
  }

  /** Só conta enquanto o jogador manda: nem na pausa, nem na cinemática, nem com um aviso no lugar dela. */
  passo(dt: number): void {
    this.#relogio += dt;
    if (!this.#visivel || !this.#atual || this.#tempo >= MOSTRA) return;
    this.#tempo += dt;
    this.#vistos.set(this.#atual, this.#relogio);
  }

  /** De 0 (escondida) a 1. */
  get nivel(): number {
    if (!this.#visivel || !this.#atual || this.#tempo >= MOSTRA) return 0;
    return Math.min(1, this.#tempo / ENTRA, (MOSTRA - this.#tempo) / SAI);
  }

  /** As linhas de um modo, com o giro da câmera se a fase o usa. */
  linhas(nome = this.#atual): readonly LinhaDeControle[] {
    const linhas = (nome && this.controles[nome]) || [];
    return this.comOlhar() ? [...linhas, GIRAR] : linhas;
  }
}
