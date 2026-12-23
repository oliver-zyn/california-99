import { limitar } from './contas';

export const TEMPO_INICIAL = 300;
/** Com quanto tempo, no mínimo, se entra numa fase: o robô leva até um minuto e meio, e gente leva mais. */
export const TEMPO_MINIMO = 180;
/** Vida que volta ao passar de fase, de 0 a 1. */
export const DESCANSO = 0.5;

/** Pontos, tempo, vida e estrelas do jogo inteiro: continuam de uma fase para a outra. */
export class Placar {
  pontos = 0;
  /** Segundos que restam. Um só para o jogo inteiro. */
  tempo = TEMPO_INICIAL;
  /** De 0 a 1. */
  vida = 1;
  estrelas = 0;
  /** Cinemática: nada tira vida e o relógio espera. */
  parado = false;

  zerar(): void {
    this.pontos = 0;
    this.tempo = TEMPO_INICIAL;
    this.vida = 1;
    this.estrelas = 0;
  }

  /** Entre uma fase e a outra: a vida volta em parte e o tempo nunca chega curto demais para jogar. */
  passarDeFase(): void {
    this.curar(DESCANSO);
    this.tempo = Math.max(this.tempo, TEMPO_MINIMO);
  }

  /** Volta ao que era na entrada de uma fase, com a vida cheia e tempo para tentar de novo. */
  retomar({ pontos, tempo, estrelas }: { pontos: number; tempo: number; estrelas: number }): void {
    this.pontos = pontos;
    this.estrelas = estrelas;
    this.tempo = Math.max(tempo, TEMPO_MINIMO);
    this.vida = 1;
  }

  somar(pontos: number): void {
    this.pontos = limitar(this.pontos + Math.round(pontos), 0, 99999);
  }

  estrela(): void {
    this.estrelas++;
    this.somar(250);
  }

  devolverTempo(segundos: number): void {
    if (this.parado && segundos < 0) return;
    this.tempo = Math.min(this.tempo + segundos, 599);
  }

  /** Tira vida (0 a 1) e diz se ainda sobrou alguma. */
  ferir(quanto: number): boolean {
    if (this.parado) return this.vida > 0;
    this.vida = Math.max(0, this.vida - quanto);
    if (this.vida < 0.005) this.vida = 0;
    return this.vida > 0;
  }

  curar(quanto: number): void {
    this.vida = Math.min(1, this.vida + quanto);
  }

  /** Conta o tempo e diz se ele acabou. */
  passo(dt: number): boolean {
    if (this.parado) return false;
    this.tempo = Math.max(0, this.tempo - dt);
    return this.tempo === 0;
  }
}

export function relogio(segundos: number): string {
  const s = Math.max(0, Math.ceil(segundos));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
