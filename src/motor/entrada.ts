import { limitar } from './contas';
import type { Aparelho } from './controles';

export type Acao = 'pular' | 'acao' | 'especial' | 'pausar';

/** O que o jogador quer fazer agora. As fases leem ações, nunca teclas. */
export interface Comandos {
  /** -1 esquerda, 1 direita. */
  x: number;
  /** 1 para a frente (cima), -1 para trás (baixo). */
  y: number;
  pular: boolean;
  acao: boolean;
  especial: boolean;
}

export interface Entrada {
  /** Direção já com zona morta, de -1 a 1 em cada eixo. */
  readonly mover: { readonly x: number; readonly y: number };
  /** Está segurando. */
  segurando(acao: Acao): boolean;
  /** Apertou neste passo. */
  apertou(acao: Acao): boolean;
  /** Soltou neste passo. */
  soltou(acao: Acao): boolean;
  /** Vibra o controle, se houver. Força de 0 a 1. */
  vibrar(forca: number, segundos: number): void;
}

const TECLAS: Record<string, Acao | 'cima' | 'baixo' | 'esquerda' | 'direita'> = {
  ArrowUp: 'cima',
  KeyW: 'cima',
  ArrowDown: 'baixo',
  KeyS: 'baixo',
  ArrowLeft: 'esquerda',
  KeyA: 'esquerda',
  ArrowRight: 'direita',
  KeyD: 'direita',
  Space: 'pular',
  Enter: 'pular',
  KeyE: 'acao',
  ShiftLeft: 'especial',
  ShiftRight: 'especial',
  Escape: 'pausar',
  KeyP: 'pausar',
};

/** Botões do controle padrão (https://w3c.github.io/gamepad/#remapping). */
const BOTOES: [number, Acao][] = [
  [0, 'pular'],
  [2, 'acao'],
  [1, 'acao'],
  [7, 'especial'],
  [5, 'especial'],
  [9, 'pausar'],
];

const ZONA_MORTA = 0.18;
const ACOES: readonly Acao[] = ['pular', 'acao', 'especial', 'pausar'];

/** Zona morta radial: o centro do analógico nunca puxa para um lado, e a borda chega a 1. */
export function semZonaMorta(x: number, y: number): [number, number] {
  const tamanho = Math.hypot(x, y);
  if (tamanho <= ZONA_MORTA) return [0, 0];
  const novo = Math.min(1, (tamanho - ZONA_MORTA) / (0.95 - ZONA_MORTA));
  return [(x / tamanho) * novo, (y / tamanho) * novo];
}

const vazias = (): Record<Acao, boolean> => ({ pular: false, acao: false, especial: false, pausar: false });

/** Junta teclado, controle e, nos testes, um piloto automático. `amostrar` roda uma vez por passo. */
export class EntradaJogo implements Entrada {
  readonly mover = { x: 0, y: 0 };
  /** Analógico direito, já com zona morta: 1 é direita e baixo. */
  readonly olhar = { x: 0, y: 0 };
  /** O último que o jogador usou. */
  aparelho: Aparelho = 'teclado';
  /** Se definido, manda no lugar do jogador. */
  piloto: (() => Partial<Comandos>) | null = null;

  #teclas = new Set<string>();
  /** Toques curtos que começaram e acabaram entre dois passos também contam. */
  #toques = new Set<string>();
  #agora = vazias();
  #antes = vazias();
  #controle: Gamepad | null = null;

  constructor(alvo?: Window) {
    if (!alvo) return;
    alvo.addEventListener('keydown', e => {
      if (!(e.code in TECLAS) || e.ctrlKey || e.metaKey || e.altKey) return;
      const foco = e.target as HTMLElement | null;
      // O controle de volume da pausa é um input, mas quem o move são as ações do jogo.
      if (foco?.closest?.('input:not([type=range]), select, textarea')) return;
      e.preventDefault();
      if (e.repeat) return;
      this.aparelho = 'teclado';
      this.#teclas.add(e.code);
      this.#toques.add(e.code);
    });
    alvo.addEventListener('keyup', e => this.#teclas.delete(e.code));
    alvo.addEventListener('blur', () => this.soltarTudo());
  }

  soltarTudo(): void {
    this.#teclas.clear();
    this.#toques.clear();
  }

  /** Esquece o que estava apertado, para um botão do menu não valer também na fase. */
  engolir(): void {
    this.#toques.clear();
    this.#antes = { ...this.#agora };
    for (const acao of ACOES) this.#antes[acao] = true;
    this.#agora = { ...this.#antes };
  }

  amostrar(): void {
    this.#antes = this.#agora;
    this.#agora = vazias();
    let x = 0;
    let y = 0;

    for (const codigo of new Set([...this.#teclas, ...this.#toques])) {
      const papel = TECLAS[codigo]!;
      if (papel === 'cima') y += 1;
      else if (papel === 'baixo') y -= 1;
      else if (papel === 'esquerda') x -= 1;
      else if (papel === 'direita') x += 1;
      else this.#agora[papel] = true;
    }
    this.#toques.clear();

    this.olhar.x = this.olhar.y = 0;
    this.#controle = typeof navigator === 'undefined' ? null : acharControle();
    if (this.#controle) {
      const { axes, buttons } = this.#controle;
      const [ax, ay] = semZonaMorta(axes[0] ?? 0, axes[1] ?? 0);
      x += ax + (buttons[15]?.pressed ? 1 : 0) - (buttons[14]?.pressed ? 1 : 0);
      y += -ay + (buttons[12]?.pressed ? 1 : 0) - (buttons[13]?.pressed ? 1 : 0);
      for (const [indice, acao] of BOTOES) if (buttons[indice]?.pressed) this.#agora[acao] = true;
      [this.olhar.x, this.olhar.y] = semZonaMorta(axes[2] ?? 0, axes[3] ?? 0);
      if (ax || ay || this.olhar.x || this.olhar.y || buttons.some(b => b.pressed)) this.aparelho = 'controle';
    }

    if (this.piloto) {
      const c = this.piloto();
      x = c.x ?? 0;
      y = c.y ?? 0;
      this.#agora.pular = !!c.pular;
      this.#agora.acao = !!c.acao;
      this.#agora.especial = !!c.especial;
    }
    this.mover.x = limitar(x, -1, 1);
    this.mover.y = limitar(y, -1, 1);
  }

  segurando(acao: Acao): boolean {
    return this.#agora[acao];
  }

  apertou(acao: Acao): boolean {
    return this.#agora[acao] && !this.#antes[acao];
  }

  soltou(acao: Acao): boolean {
    return !this.#agora[acao] && this.#antes[acao];
  }

  vibrar(forca: number, segundos: number): void {
    const motor = this.#controle?.vibrationActuator;
    if (!motor) return;
    motor
      .playEffect('dual-rumble', {
        duration: segundos * 1000,
        strongMagnitude: limitar(forca, 0, 1),
        weakMagnitude: limitar(forca * 0.6, 0, 1),
      })
      .catch(() => undefined);
  }
}

function acharControle(): Gamepad | null {
  for (const controle of navigator.getGamepads?.() ?? []) if (controle?.connected) return controle;
  return null;
}
