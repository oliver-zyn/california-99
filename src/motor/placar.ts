import { limitar } from './contas';

export const TEMPO_INICIAL = 300;

/** Pontos, tempo, vida e estrelas do jogo inteiro: continuam de uma fase para a outra. */
export class Placar {
  pontos = 0;
  /** Segundos que restam. Um só para o jogo inteiro. */
  tempo = TEMPO_INICIAL;
  /** De 0 a 1. */
  vida = 1;
  estrelas = 0;

  zerar(): void {
    this.pontos = 0;
    this.tempo = TEMPO_INICIAL;
    this.vida = 1;
    this.estrelas = 0;
  }

  somar(pontos: number): void {
    this.pontos = limitar(this.pontos + Math.round(pontos), 0, 99999);
  }

  estrela(): void {
    this.estrelas++;
    this.somar(250);
  }

  devolverTempo(segundos: number): void {
    this.tempo = Math.min(this.tempo + segundos, 599);
  }

  /** Tira vida (0 a 1) e diz se ainda sobrou alguma. */
  ferir(quanto: number): boolean {
    this.vida = Math.max(0, this.vida - quanto);
    if (this.vida < 0.005) this.vida = 0;
    return this.vida > 0;
  }

  curar(quanto: number): void {
    this.vida = Math.min(1, this.vida + quanto);
  }

  /** Conta o tempo e diz se ele acabou. */
  passo(dt: number): boolean {
    this.tempo = Math.max(0, this.tempo - dt);
    return this.tempo === 0;
  }
}

export function relogio(segundos: number): string {
  const s = Math.max(0, Math.ceil(segundos));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
