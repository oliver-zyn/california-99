import { Vector3 } from 'three';
import { TAU, aproximar, degrau, giroCurto, limitar } from '../../motor/contas';
import type { Sorteio } from '../../motor/sorteio';
import { BAIA, FIM, FLORESTA, type Fundo, type Pedra, TETO } from './fundo';
import type { Nadador } from './nado';

export type EstadoDoTubarao = 'longe' | 'ronda' | 'anuncio' | 'investida' | 'passou' | 'tonto';

/** Metros do centro do tubarão até o focinho. */
export const FOCINHO = 2.3;
const DISTANCIA_DA_MORDIDA = 1.15;
/** Segundos do parafuso da arrancada em que os dentes não pegam: vale a hora, não só o lado. */
const ESQUIVA = 0.38;
/** Com o focinho a esta distância, o tubarão não corrige mais o rumo: é a hora de escapar. */
const TRAVA = 6;
/** Metros do eixo do tubarão até o quadril de quem passa rente a ele. */
const CORPO = 1.15;
const VELOCIDADE_DO_ATAQUE = 11.5;
export const ANUNCIO = 1.15;
/** Altura em que ele espera, na água aberta. */
const NIVEL = -31;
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
  /** Pedra em que ele bate depois do último ataque. */
  #pedra: Pedra | null = null;

  constructor(
    readonly fundo: Fundo,
    private readonly sorteio: Sorteio,
  ) {
    this.#volta = sorteio.valor() * TAU;
    const z = BAIA + 44;
    this.posicao.set(fundo.centro(z) + 14, NIVEL, z);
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
        const z = BAIA + 44;
        alvo.set(this.fundo.centro(z) + Math.sin(this.#volta) * 17, NIVEL, z + Math.cos(this.#volta) * 15);
        rapidez = 5;
        if (j.z > BAIA + 10) this.#mudar('ronda');
        break;
      }
      case 'ronda': {
        this.#descanso -= dt;
        this.#volta += dt * 0.7 * this.#sentido;
        if (Math.abs(this.#volta) > 1) this.#sentido = this.#volta > 0 ? -1 : 1;
        // Sempre onde a câmera, às costas do jogador, o alcança.
        const a = jogador.rumo + limitar(this.#volta, -1.1, 1.1) * 0.6;
        const sobe = Math.sin(jogador.subida * 0.75) * 13.5 + 1.2 + Math.sin(this.tempo * 0.9);
        alvo.set(j.x + Math.sin(a) * 13.5, j.y + sobe, j.z + Math.cos(a) * 13.5);
        const longe = this.posicao.distanceTo(alvo);
        const ultimo = j.z > ULTIMO;
        rapidez = limitar(4 + longe * 0.75, 5, ultimo ? 15 : 12);
        if (ultimo) agilidade = 2.8;
        const deLado = Math.abs(giroCurto(jogador.rumo, Math.atan2(this.posicao.x - j.x, this.posicao.z - j.z)));
        const d = this.posicao.distanceTo(j);
        // Só investe de onde é visto parando e abrindo a boca.
        const naFrente = deLado < 0.6 && Math.abs(Math.asin(limitar((this.posicao.y - j.y) / d, -1, 1)) - jogador.subida * 0.75) < 0.36;
        if (this.#descanso < 0 && ((naFrente && d > 11 && d < 18) || (deLado < 0.7 && this.#descanso < (ultimo ? -2.2 : -7)) || this.#descanso < -14)) {
          this.#mudar('anuncio');
          this.aoAnunciar();
        }
        break;
      }
      case 'anuncio':
        this.#mirar(jogador);
        rapidez = 1.2;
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
        // Corrige até travar; dali em diante segue reto.
        this.#mirar(jogador);
        agilidade = this.#menor > TRAVA ? 2.4 : 0;
        if (d < DISTANCIA_DA_MORDIDA && !this.#acertou && jogador.desdeArrancada > ESQUIVA) {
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
          const r = (this.#pedra ??= this.#pedraAFrente(j));
          alvo.set(r.x, limitar(j.y + 0.5, r.y - r.ry * 0.3, r.y + r.ry * 0.5), r.z);
          rapidez = 14;
          agilidade = this.tempo > 0.5 ? 4 : 0.1;
          const f = this.focinho;
          const bateu = Math.hypot((f.x - r.x) / (r.rx + 0.3), (f.y - r.y) / (r.ry + 0.3), (f.z - r.z) / (r.rz + 0.3)) < 1;
          if (bateu || this.tempo > 6) {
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
        // Vem cambaleando até o jogador, mais rápido do que ele nada: sempre dá para subir.
        rapidez = this.tempo > 0.8 ? limitar(this.posicao.distanceTo(j), 7, 12) : 0.3;
        agilidade = 2.6;
        alvo.copy(j);
        break;
    }
    if (this.estado === 'ronda' && j.z > ULTIMO) this.#descanso = Math.min(this.#descanso, 0.4);

    this.#virar(dt, agilidade);
    // Tonto, deriva direto até o alvo: nadando em curva, ficaria dando voltas em torno dele.
    if (this.estado === 'tonto') rota.copy(alvo).sub(this.posicao).normalize();
    else this.frente(rota);
    rota.multiplyScalar(rapidez);
    this.velocidade.lerp(rota, 1 - Math.exp(-(this.estado === 'investida' ? 5 : 2.4) * dt));
    this.posicao.addScaledVector(this.velocidade, dt);
    this.fundo.empurrar(this.posicao, 1.2);
    this.posicao.y = Math.min(this.posicao.y, TETO + 1);
    // Na investida, só quem arrancou é jogado para o lado; os outros são mordidos.
    const rente = this.estado === 'investida' ? jogador.desdeArrancada < 0.9 : this.estado === 'passou' || this.estado === 'ronda';
    if (rente) this.#afastarJogador(dt, jogador);

    const abre =
      this.estado === 'anuncio' ? degrau(0.1, 0.8, this.tempo)
      : this.estado === 'investida' ? 1
      : this.estado === 'tonto' ? 0.25
      : 0;
    this.boca = aproximar(this.boca, abre, this.estado === 'passou' ? 9 : 6, dt);
  }

  /** Aponta para onde o jogador vai estar se seguir como está: quem não desvia leva a mordida. */
  #mirar(jogador: Nadador): void {
    const { posicao, velocidade } = jogador;
    let falta = 0;
    for (let i = 0; i < 4; i++) {
      alvo.copy(posicao).addScaledVector(velocidade, falta);
      falta = Math.min(1.4, Math.max(0, alvo.distanceTo(this.posicao) - FOCINHO) / VELOCIDADE_DO_ATAQUE);
    }
  }

  /** O corpo que passa rente empurra o jogador para o lado, em vez de atravessá-lo. */
  #afastarJogador(dt: number, jogador: Nadador): void {
    const p = jogador.posicao;
    this.frente(rota);
    ponta.copy(p).sub(this.posicao);
    ponta.addScaledVector(rota, -limitar(ponta.dot(rota), -FOCINHO, FOCINHO + 0.6));
    const d = ponta.length();
    if (d >= CORPO) return;
    if (d < 0.01) ponta.set(rota.z, 0, -rota.x);
    p.addScaledVector(ponta.normalize(), Math.min(CORPO - d, 14 * dt));
    this.fundo.empurrar(p, 0.55);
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

  /** O pilar mais perto de um ponto adiante do jogador, sempre dentro da passagem. */
  #pedraAFrente(j: Vector3): Pedra {
    const z = Math.min(j.z + 9, FIM - 14);
    const x = this.fundo.caminho(z);
    const longe = (r: Pedra) => Math.hypot(r.x - x, r.z - z);
    return this.fundo.pedras.reduce((a, b) => (longe(b) < longe(a) ? b : a));
  }

  #mudar(estado: EstadoDoTubarao): void {
    this.estado = estado;
    this.tempo = 0;
  }
}

const alvo = new Vector3();
const rota = new Vector3();
const ponta = new Vector3();
