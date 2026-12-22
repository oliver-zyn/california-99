import { Vector3 } from 'three';
import { TAU, aproximar, degrau, giroCurto, limitar } from '../../motor/contas';
import type { Sorteio } from '../../motor/sorteio';
import { BAIA, FIM, FLORESTA, type Fundo } from './fundo';
import type { Nadador } from './nado';

export type EstadoDoTubarao = 'longe' | 'ronda' | 'anuncio' | 'investida' | 'passou' | 'tonto';

/** Metros do centro do tubarão até o focinho. */
export const FOCINHO = 2.3;
const DISTANCIA_DA_MORDIDA = 1.25;
/** A esta distância o tubarão não corrige mais o rumo: é a hora de escapar. */
const TRAVA = 6.5;
const VELOCIDADE_DO_ATAQUE = 11.5;
export const ANUNCIO = 1.15;
/** Daqui em diante, o próximo ataque é o último. */
const ULTIMO = FIM - 40;

/**
 * O tubarão que persegue: cerca pela frente, onde o jogador vê, para e abre a boca, investe em
 * linha e passa direto se errar. Depois do último ataque bate na pedra e fica tonto.
 */
export class Cacador {
  readonly posicao = new Vector3();
  readonly velocidade = new Vector3(0, 0, 1);
  rumo = 0;
  subida = 0;
  /** Giro por segundo, para o corpo curvar. */
  curva = 0;
  boca = 0;
  estado: EstadoDoTubarao = 'longe';
  tempo = 0;
  ataques = 0;
  /** Ataques de que o jogador escapou. */
  escapes = 0;
  aoAnunciar: () => void = () => undefined;
  aoInvestir: () => void = () => undefined;
  aoMorder: () => void = () => undefined;
  aoErrar: (porPouco: boolean) => void = () => undefined;
  aoBater: () => void = () => undefined;

  #volta: number;
  #sentido: 1 | -1 = 1;
  #descanso = 2.5;
  #acertou = false;
  #menor = Infinity;

  constructor(
    readonly fundo: Fundo,
    private readonly sorteio: Sorteio,
  ) {
    this.#volta = sorteio.valor() * TAU;
    const z = BAIA + 58;
    this.posicao.set(fundo.centro(z) + 14, fundo.altura(fundo.centro(z), z) + 13, z);
  }

  get focinho(): Vector3 {
    return this.frente(ponta).multiplyScalar(FOCINHO).add(this.posicao);
  }

  frente(alvo: Vector3): Vector3 {
    const c = Math.cos(this.subida);
    return alvo.set(Math.sin(this.rumo) * c, Math.sin(this.subida), Math.cos(this.rumo) * c);
  }

  /** O jogador voltou de um tombo: o tubarão se afasta e começa de novo. */
  afastar(jogador: Nadador): void {
    if (this.estado === 'longe' || this.estado === 'tonto') return;
    jogador.frente(rota).multiplyScalar(17).add(jogador.posicao);
    this.posicao.copy(rota).setY(jogador.posicao.y + 4);
    this.fundo.empurrar(this.posicao, 1.4);
    this.#mudar('ronda');
    this.#descanso = 3.5;
    this.boca = 0;
  }

  passo(dt: number, jogador: Nadador): void {
    this.tempo += dt;
    const j = jogador.posicao;
    let rapidez = 7;
    let agilidade = 1.9;
    switch (this.estado) {
      case 'longe': {
        // Passeia pela baía até o jogador chegar.
        this.#volta += dt * 0.35;
        const z = BAIA + 58;
        alvo.set(this.fundo.centro(z) + Math.sin(this.#volta) * 17, -14, z + Math.cos(this.#volta) * 15);
        rapidez = 5;
        if (j.z > BAIA + 12) this.#mudar('ronda');
        break;
      }
      case 'ronda': {
        this.#descanso -= dt;
        this.#volta += dt * 0.7 * this.#sentido;
        if (Math.abs(this.#volta) > 1) this.#sentido = this.#volta > 0 ? -1 : 1;
        const a = jogador.rumo + limitar(this.#volta, -1.1, 1.1) * 0.9;
        alvo.set(j.x + Math.sin(a) * 13.5, j.y + 1.8 + Math.sin(this.tempo * 0.9) * 1.4, j.z + Math.cos(a) * 13.5);
        const longe = this.posicao.distanceTo(alvo);
        const ultimo = j.z > ULTIMO;
        rapidez = limitar(4 + longe * 0.75, 5, ultimo ? 15 : 12);
        if (ultimo) agilidade = 2.8;
        const naFrente = Math.abs(giroCurto(jogador.rumo, Math.atan2(this.posicao.x - j.x, this.posicao.z - j.z)));
        const d = this.posicao.distanceTo(j);
        if (this.#descanso < 0 && ((naFrente < 0.75 && d > 9 && d < 17) || this.#descanso < (ultimo ? -2.2 : -7))) {
          this.#mudar('anuncio');
          this.aoAnunciar();
        }
        break;
      }
      case 'anuncio':
        alvo.copy(j);
        rapidez = 1.6;
        agilidade = 4.5;
        if (this.tempo > ANUNCIO) {
          this.#mudar('investida');
          this.#acertou = false;
          this.#menor = Infinity;
          this.ataques++;
          this.aoInvestir();
        }
        break;
      case 'investida': {
        const d = this.focinho.distanceTo(j);
        this.#menor = Math.min(this.#menor, d);
        rapidez = VELOCIDADE_DO_ATAQUE;
        // Mira onde o jogador vai estar, até travar.
        alvo.copy(j).addScaledVector(jogador.velocidade, Math.min(0.9, d / 16));
        agilidade = d > TRAVA && this.#menor > TRAVA ? 1.9 : 0;
        if (d < DISTANCIA_DA_MORDIDA && !this.#acertou) {
          this.#acertou = true;
          this.aoMorder();
          this.#mudar('passou');
        } else if ((d > this.#menor + 1.6 && this.#menor < 9) || this.tempo > 3.5) {
          this.escapes++;
          this.aoErrar(this.#menor < 3.2);
          this.#mudar('passou');
        }
        break;
      }
      case 'passou':
        rapidez = 9;
        agilidade = this.tempo > 0.9 ? 1.7 : 0.1;
        alvo.copy(j).addScaledVector(jogador.frente(rota), 20).setY(j.y + 4);
        if (j.z > ULTIMO) {
          // O último: contorna o jogador com raiva demais e bate de cabeça na pedra à frente dele.
          const z = Math.min(j.z + 9, FIM - 9);
          alvo.set(this.fundo.caminho(z), 0, z);
          alvo.y = limitar(j.y + 0.5, this.fundo.altura(alvo.x, z) + 2.5, -5);
          rapidez = 14;
          agilidade = this.tempo > 0.5 ? 4 : 0.1;
          if (this.posicao.distanceTo(alvo) < 2.6 || this.tempo > 4.5) {
            this.#mudar('tonto');
            this.velocidade.multiplyScalar(-0.15);
            this.aoBater();
          }
        } else if (this.tempo > 2.2) {
          this.#mudar('ronda');
          this.#descanso = (j.z > FLORESTA ? 1.2 : 2.2) + this.sorteio.valor() * 1.6;
        }
        break;
      case 'tonto':
        // Vem devagar até o jogador, que assim sempre consegue subir.
        rapidez = this.tempo > 2 ? 1.5 : 0.3;
        agilidade = 0.5;
        alvo.copy(j);
        break;
    }
    if (this.estado === 'ronda' && j.z > ULTIMO) this.#descanso = Math.min(this.#descanso, 0.4);

    this.#virar(dt, agilidade);
    this.frente(rota).multiplyScalar(rapidez);
    this.velocidade.lerp(rota, 1 - Math.exp(-(this.estado === 'investida' ? 5 : 2.4) * dt));
    this.posicao.addScaledVector(this.velocidade, dt);
    this.fundo.empurrar(this.posicao, 1.2);
    this.posicao.y = Math.min(this.posicao.y, -1.8);

    const abre =
      this.estado === 'anuncio' ? degrau(0.1, 0.8, this.tempo)
      : this.estado === 'investida' ? 1
      : this.estado === 'tonto' ? 0.25
      : 0;
    this.boca = aproximar(this.boca, abre, this.estado === 'passou' ? 9 : 6, dt);
  }

  #virar(dt: number, agilidade: number): void {
    rota.copy(alvo).sub(this.posicao);
    const plano = Math.hypot(rota.x, rota.z);
    const falta = giroCurto(this.rumo, Math.atan2(rota.x, rota.z));
    const giro = limitar(falta * 3, -agilidade, agilidade);
    this.curva = aproximar(this.curva, giro, 5, dt);
    this.rumo += this.curva * dt;
    const sobe = limitar(Math.atan2(rota.y, plano), -0.9, 0.9);
    this.subida += limitar((sobe - this.subida) * 3, -agilidade, agilidade) * dt;
  }

  #mudar(estado: EstadoDoTubarao): void {
    this.estado = estado;
    this.tempo = 0;
  }
}

const alvo = new Vector3();
const rota = new Vector3();
const ponta = new Vector3();
