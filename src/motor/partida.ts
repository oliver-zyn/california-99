import { acharFase } from './fases';
import { limitar } from './contas';
import type { Placar } from './placar';
import { type Escolha, PERSONAGENS } from './tipos';

/** Como o jogador entrou na fase em que está: é daqui que ele continua. */
export interface Partida {
  fase: string;
  escolha: Escolha;
  pontos: number;
  tempo: number;
  estrelas: number;
}

const CHAVE = 'california99.partida';

interface Guardado {
  recorde: number;
  partida: Partida | null;
}

const numero = (v: unknown, maximo: number) =>
  typeof v === 'number' && Number.isFinite(v) ? limitar(v, 0, maximo) : 0;

function lerPartida(v: unknown): Partida | null {
  const p = (v ?? {}) as Partial<Record<keyof Partida, unknown>>;
  const { fase, escolha } = p;
  if (typeof fase !== 'string' || !acharFase(fase) || acharFase(fase)!.oculta) return null;
  const vale = typeof escolha === 'string' && (escolha === 'elenco' || Object.hasOwn(PERSONAGENS, escolha));
  return {
    fase,
    escolha: vale ? (escolha as Escolha) : 'elenco',
    pontos: Math.round(numero(p.pontos, 99999)),
    tempo: numero(p.tempo, 599),
    estrelas: Math.round(numero(p.estrelas, 999)),
  };
}

/** Recorde e fase em que o jogador parou, guardados no navegador dele. */
export class Memoria {
  recorde = 0;
  partida: Partida | null = null;

  constructor() {
    try {
      const salvo = JSON.parse(localStorage.getItem(CHAVE) ?? '{}') as Partial<Guardado> | null;
      this.recorde = Math.round(numero(salvo?.recorde, 99999));
      this.partida = lerPartida(salvo?.partida);
    } catch {
      // Sem armazenamento ou com lixo guardado: começa do zero.
    }
  }

  /** Ao entrar numa fase. */
  entrar(fase: string, escolha: Escolha, { pontos, tempo, estrelas }: Placar): void {
    this.partida = { fase, escolha, pontos, tempo, estrelas };
    this.#gravar();
  }

  /** Ao fim de uma fase ou do jogo. Diz se o recorde caiu. */
  pontuar(pontos: number): boolean {
    if (!(pontos > this.recorde)) return false;
    this.recorde = pontos;
    this.#gravar();
    return true;
  }

  /** Terminou o jogo: não há de onde continuar. */
  terminar(): void {
    this.partida = null;
    this.#gravar();
  }

  #gravar(): void {
    const { recorde, partida } = this;
    try {
      localStorage.setItem(CHAVE, JSON.stringify({ recorde, partida } satisfies Guardado));
    } catch {
      // Armazenamento bloqueado ou cheio: vale até fechar a página.
    }
  }
}
